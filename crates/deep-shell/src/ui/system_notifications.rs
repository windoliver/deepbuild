// Copyright Zed Industries, Inc.
// Licensed under the Apache License, Version 2.0: http://www.apache.org/licenses/LICENSE-2.0

use futures::StreamExt as _;

use super::app::App;
use super::executor::Task;
use super::SharedString;

#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct SystemNotification {
    pub tag: SharedString,
    pub title: SharedString,
    pub body: SharedString,
    pub actions: Vec<SystemNotificationAction>,
}

#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct SystemNotificationAction {
    pub id: SharedString,
    pub label: SharedString,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct SystemNotificationResponse {
    pub tag: SharedString,
    pub action_id: Option<SharedString>,
}

impl App {
    pub fn show_system_notification(&mut self, notification: SystemNotification) {
        center::send(center::Command::Show(notification));
    }

    pub fn dismiss_system_notification(&mut self, tag: &str) -> Task<()> {
        match center::send(center::Command::Dismiss(tag.to_owned().into())) {
            Some(done) => self.background_spawn(async move {
                let _ = done.await;
            }),
            None => Task::ready(()),
        }
    }

    pub fn on_system_notification_response(
        &mut self,
        mut f: impl FnMut(SystemNotificationResponse, &mut App) + 'static,
    ) {
        let Some(mut responses) = center::responses() else {
            return;
        };
        self.spawn(async move |cx| {
            while let Some(response) = responses.next().await {
                cx.update(|cx| f(response, cx));
            }
        })
        .detach();
    }
}

#[cfg(not(target_os = "macos"))]
mod center {
    use futures::channel::{mpsc, oneshot};

    use super::{SharedString, SystemNotification, SystemNotificationResponse};

    pub enum Command {
        Show(SystemNotification),
        Dismiss(SharedString),
    }

    pub fn send(command: Command) -> Option<oneshot::Receiver<()>> {
        match command {
            Command::Show(notification) => drop(notification),
            Command::Dismiss(tag) => drop(tag),
        }
        None
    }

    pub fn responses() -> Option<mpsc::UnboundedReceiver<SystemNotificationResponse>> {
        None
    }
}

#[cfg(target_os = "macos")]
mod center {
    use std::cell::RefCell;
    use std::collections::HashMap;
    use std::sync::mpsc::{channel, Sender};

    use block2::RcBlock;
    use futures::channel::{mpsc, oneshot};
    use objc2::rc::{autoreleasepool, Retained};
    use objc2::runtime::{Bool, NSObject, NSObjectProtocol, ProtocolObject};
    use objc2::{define_class, msg_send, AllocAnyThread, DefinedClass};
    use objc2_foundation::{NSArray, NSBundle, NSError, NSSet, NSString};
    use objc2_user_notifications::{
        UNAuthorizationOptions, UNMutableNotificationContent, UNNotification, UNNotificationAction,
        UNNotificationActionOptions, UNNotificationCategory, UNNotificationCategoryOptions,
        UNNotificationDefaultActionIdentifier, UNNotificationPresentationOptions,
        UNNotificationRequest, UNNotificationResponse, UNUserNotificationCenter,
        UNUserNotificationCenterDelegate,
    };

    use super::{
        SharedString, SystemNotification, SystemNotificationAction, SystemNotificationResponse,
    };

    pub enum Command {
        Show(SystemNotification),
        Dismiss(SharedString),
    }

    struct Started {
        commands: Sender<(Command, oneshot::Sender<()>)>,
        responses: Option<mpsc::UnboundedReceiver<SystemNotificationResponse>>,
        _delegate: Retained<ResponseDelegate>,
    }

    thread_local! {
        static STARTED: RefCell<Option<Option<Started>>> = const { RefCell::new(None) };
    }

    fn with_started<R>(f: impl FnOnce(&mut Started) -> R) -> Option<R> {
        STARTED.with_borrow_mut(|started| started.get_or_insert_with(start).as_mut().map(f))
    }

    pub fn send(command: Command) -> Option<oneshot::Receiver<()>> {
        with_started(|started| {
            let (done, finished) = oneshot::channel();
            started
                .commands
                .send((command, done))
                .ok()
                .map(|_| finished)
        })
        .flatten()
    }

    pub fn responses() -> Option<mpsc::UnboundedReceiver<SystemNotificationResponse>> {
        with_started(|started| started.responses.take()).flatten()
    }

    fn start() -> Option<Started> {
        NSBundle::mainBundle().bundleIdentifier()?;
        let (sender, receiver) = mpsc::unbounded();
        let delegate = autoreleasepool(|_| {
            let delegate = ResponseDelegate::new(sender);
            UNUserNotificationCenter::currentNotificationCenter()
                .setDelegate(Some(ProtocolObject::from_ref(&*delegate)));
            delegate
        });
        let (commands, pending) = channel::<(Command, oneshot::Sender<()>)>();
        std::thread::Builder::new()
            .name("system-notifications".into())
            .spawn(move || {
                let mut center = autoreleasepool(|_| Center::new());
                for (command, done) in pending {
                    autoreleasepool(|_| match command {
                        Command::Show(notification) => center.show(notification),
                        Command::Dismiss(tag) => center.dismiss(&tag),
                    });
                    let _ = done.send(());
                }
            })
            .ok()?;
        Some(Started {
            commands,
            responses: Some(receiver),
            _delegate: delegate,
        })
    }

    type Categories =
        HashMap<Vec<SystemNotificationAction>, (SharedString, Retained<UNNotificationCategory>)>;

    struct Center {
        center: Retained<UNUserNotificationCenter>,
        categories: Categories,
        authorization_requested: bool,
    }

    impl Center {
        fn new() -> Center {
            Center {
                center: UNUserNotificationCenter::currentNotificationCenter(),
                categories: HashMap::new(),
                authorization_requested: false,
            }
        }

        fn request_authorization(&mut self) {
            if std::mem::replace(&mut self.authorization_requested, true) {
                return;
            }
            let completion = RcBlock::new(|granted: Bool, error: *mut NSError| {
                if let Some(error) = unsafe { error.as_ref() } {
                    eprintln!(
                        "deep-shell: notification authorization failed: {}",
                        error.localizedDescription()
                    );
                } else if !granted.as_bool() {
                    eprintln!("deep-shell: notification authorization denied");
                }
            });
            self.center
                .requestAuthorizationWithOptions_completionHandler(
                    UNAuthorizationOptions::Alert | UNAuthorizationOptions::Sound,
                    &completion,
                );
        }

        fn show(&mut self, notification: SystemNotification) {
            self.request_authorization();
            let content = UNMutableNotificationContent::new();
            content.setTitle(&NSString::from_str(&notification.title));
            content.setBody(&NSString::from_str(&notification.body));
            if !notification.actions.is_empty() {
                let category = self.category(&notification.actions);
                content.setCategoryIdentifier(&NSString::from_str(&category));
            }
            let request = UNNotificationRequest::requestWithIdentifier_content_trigger(
                &NSString::from_str(&notification.tag),
                &content,
                None,
            );
            let completion = RcBlock::new(|error: *mut NSError| {
                if let Some(error) = unsafe { error.as_ref() } {
                    eprintln!(
                        "deep-shell: a notification wasn't delivered: {}",
                        error.localizedDescription()
                    );
                }
            });
            self.center
                .addNotificationRequest_withCompletionHandler(&request, Some(&completion));
        }

        fn category(&mut self, actions: &[SystemNotificationAction]) -> SharedString {
            if let Some((identifier, _)) = self.categories.get(actions) {
                return identifier.clone();
            }
            let identifier =
                SharedString::from(format!("deep-shell-notification-{}", self.categories.len()));
            let made: Vec<Retained<UNNotificationAction>> = actions
                .iter()
                .map(|action| {
                    UNNotificationAction::actionWithIdentifier_title_options(
                        &NSString::from_str(&action.id),
                        &NSString::from_str(&action.label),
                        UNNotificationActionOptions::empty(),
                    )
                })
                .collect();
            let category =
                UNNotificationCategory::categoryWithIdentifier_actions_intentIdentifiers_options(
                    &NSString::from_str(&identifier),
                    &NSArray::from_retained_slice(&made),
                    &NSArray::new(),
                    UNNotificationCategoryOptions::empty(),
                );
            self.categories
                .insert(actions.to_vec(), (identifier.clone(), category));
            let all: Vec<Retained<UNNotificationCategory>> = self
                .categories
                .values()
                .map(|(_, category)| category.clone())
                .collect();
            self.center
                .setNotificationCategories(&NSSet::from_retained_slice(&all));
            identifier
        }

        fn dismiss(&self, tag: &str) {
            let identifiers = NSArray::from_retained_slice(&[NSString::from_str(tag)]);
            self.center
                .removePendingNotificationRequestsWithIdentifiers(&identifiers);
            self.center
                .removeDeliveredNotificationsWithIdentifiers(&identifiers);
        }
    }

    struct DelegateIvars {
        sender: mpsc::UnboundedSender<SystemNotificationResponse>,
    }

    define_class!(
        #[unsafe(super(NSObject))]
        #[name = "DeepShellNotificationDelegate"]
        #[ivars = DelegateIvars]
        struct ResponseDelegate;

        unsafe impl NSObjectProtocol for ResponseDelegate {}

        unsafe impl UNUserNotificationCenterDelegate for ResponseDelegate {
            #[unsafe(method(userNotificationCenter:didReceiveNotificationResponse:withCompletionHandler:))]
            fn did_receive_notification_response(
                &self,
                _center: &UNUserNotificationCenter,
                response: &UNNotificationResponse,
                completion_handler: &block2::DynBlock<dyn Fn()>,
            ) {
                let tag = response.notification().request().identifier().to_string();
                let action = response.actionIdentifier();
                let action_id = if &*action == unsafe { UNNotificationDefaultActionIdentifier } {
                    None
                } else {
                    Some(SharedString::from(action.to_string()))
                };
                let _ = self
                    .ivars()
                    .sender
                    .unbounded_send(SystemNotificationResponse {
                        tag: SharedString::from(tag),
                        action_id,
                    });
                completion_handler.call(());
            }

            #[unsafe(method(userNotificationCenter:willPresentNotification:withCompletionHandler:))]
            fn will_present_notification(
                &self,
                _center: &UNUserNotificationCenter,
                _notification: &UNNotification,
                completion_handler: &block2::DynBlock<dyn Fn(UNNotificationPresentationOptions)>,
            ) {
                completion_handler.call((UNNotificationPresentationOptions::Banner
                    | UNNotificationPresentationOptions::List,));
            }
        }
    );

    impl ResponseDelegate {
        fn new(sender: mpsc::UnboundedSender<SystemNotificationResponse>) -> Retained<Self> {
            let this = Self::alloc().set_ivars(DelegateIvars { sender });
            unsafe { msg_send![super(this), init] }
        }
    }
}
