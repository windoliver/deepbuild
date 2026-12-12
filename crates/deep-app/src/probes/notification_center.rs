use std::{ptr::NonNull, sync::mpsc, time::Duration};

use block2::RcBlock;
use deep_app::notify::{Notification, NotificationSetting};
use objc2::runtime::Bool;
use objc2_foundation::{NSArray, NSBundle, NSError};
use objc2_user_notifications::{
    UNAlertStyle, UNAuthorizationOptions, UNAuthorizationStatus, UNNotification,
    UNNotificationSettings, UNUserNotificationCenter,
};

/// What macOS says of the app's notifications; `None` outside the bundle, or when the OS doesn't answer.
pub fn setting() -> Option<NotificationSetting> {
    NSBundle::mainBundle().bundleIdentifier()?;
    let (sender, receiver) = mpsc::channel();
    let read = RcBlock::new(move |settings: NonNull<UNNotificationSettings>| {
        // SAFETY: the OS passes valid settings for the call's duration.
        let settings = unsafe { settings.as_ref() };
        let _ = sender.send(
            if settings.authorizationStatus() == UNAuthorizationStatus::Denied {
                NotificationSetting::Denied
            } else if settings.authorizationStatus() == UNAuthorizationStatus::NotDetermined {
                NotificationSetting::NotAsked
            } else if settings.authorizationStatus() != UNAuthorizationStatus::NotDetermined
                && settings.alertStyle() == UNAlertStyle::None
            {
                NotificationSetting::AlertsNone
            } else {
                NotificationSetting::Allowed
            },
        );
    });
    UNUserNotificationCenter::currentNotificationCenter()
        .getNotificationSettingsWithCompletionHandler(&read);
    receiver.recv_timeout(Duration::from_secs(2)).ok()
}

/// Has macOS ask whether the app may notify you, alerts and sounds (#1100), and calls `answered` once you have,
/// from whatever thread the OS answers on; outside the bundle, where the center aborts the process, nothing.
pub fn request(answered: impl Fn() + 'static) {
    if NSBundle::mainBundle().bundleIdentifier().is_none() {
        return;
    }
    let done = RcBlock::new(move |_granted: Bool, _error: *mut NSError| answered());
    UNUserNotificationCenter::currentNotificationCenter()
        .requestAuthorizationWithOptions_completionHandler(
            UNAuthorizationOptions::Alert | UNAuthorizationOptions::Sound,
            &done,
        );
}

/// What Notification Center holds from the app's bundle, as the OS lists it: each one's tag as its session and
/// no ask, which only the record can name. `None` outside the bundle, where the center aborts the process, as
/// gpui notes, or when the OS doesn't answer.
pub fn delivered() -> Option<Vec<Notification>> {
    NSBundle::mainBundle().bundleIdentifier()?;
    let (sender, receiver) = mpsc::channel();
    let listed = RcBlock::new(move |list: NonNull<NSArray<UNNotification>>| {
        // SAFETY: the OS passes a valid array for the call's duration.
        let list = unsafe { list.as_ref() };
        let held: Vec<Notification> = list
            .iter()
            .map(|notification| {
                let request = notification.request();
                let content = request.content();
                let title = content.title().to_string();
                Notification {
                    ask: None,
                    session: request.identifier().to_string(),
                    text: format!("{title}\n{}", content.body()),
                    title,
                    sound: None,
                }
            })
            .collect();
        let _ = sender.send(held);
    });
    UNUserNotificationCenter::currentNotificationCenter()
        .getDeliveredNotificationsWithCompletionHandler(&listed);
    receiver.recv_timeout(Duration::from_secs(10)).ok()
}

pub fn grant() {
    if NSBundle::mainBundle().bundleIdentifier().is_none() {
        blocked("deep-app runs outside an app bundle, where Notification Center holds no grant for it; run it from DeepBuild.app");
    }
    let (sender, receiver) = mpsc::channel();
    let read = RcBlock::new(move |settings: NonNull<UNNotificationSettings>| {
        let _ = sender.send(unsafe { settings.as_ref() }.authorizationStatus());
    });
    UNUserNotificationCenter::currentNotificationCenter()
        .getNotificationSettingsWithCompletionHandler(&read);
    let Ok(status) = receiver.recv_timeout(Duration::from_secs(10)) else {
        blocked("Notification Center didn't say the app's grant within 10 s");
    };
    let authorization = match status {
        UNAuthorizationStatus::Authorized => "authorized".to_owned(),
        UNAuthorizationStatus::Denied => "denied".to_owned(),
        UNAuthorizationStatus::NotDetermined => "notDetermined".to_owned(),
        UNAuthorizationStatus::Provisional => "provisional".to_owned(),
        UNAuthorizationStatus::Ephemeral => "ephemeral".to_owned(),
        other => other.0.to_string(),
    };
    println!("{}", serde_json::json!({ "authorization": authorization }));
}

fn blocked(why: &str) -> ! {
    eprintln!("BLOCKED: {why}");
    std::process::exit(3);
}

/// `--notification-center`: one JSON line per notification it holds.
pub fn print() {
    let Some(held) = delivered() else {
        eprintln!("deep-app: Notification Center didn't list the app's notifications (run it from the bundle)");
        std::process::exit(1);
    };
    for notification in held {
        let body = notification
            .text
            .split_once('\n')
            .map_or("", |(_, body)| body);
        let line = serde_json::json!({"tag": notification.session, "title": notification.title, "body": body});
        println!("{line}");
    }
}
