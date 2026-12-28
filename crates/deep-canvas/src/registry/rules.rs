use std::any::{Any, TypeId};
use std::collections::{BTreeMap, BTreeSet};
use std::sync::Arc;

use serde_json::Value;

use super::{Cost, Raised, Registrar, Rule, Sealed, SealedModule};

pub type PlantedRule = fn(&Value, &str, &Value, Option<&str>) -> Vec<Raised>;

pub type HostRule = fn(&Value, &str, &Value, &Services) -> Vec<Raised>;

pub type IssueRule = fn(&Value, &str, &Value, Option<&str>) -> Vec<crate::document::Issue>;

pub type DocumentRule = fn(&Value) -> Vec<crate::document::Issue>;

#[derive(Clone, Debug, PartialEq)]
pub struct FurtherView {
    pub id: String,
    pub px: f64,
    pub flat_px: f64,
    pub keep: Option<BTreeSet<String>>,
}

#[derive(Clone, Default)]
pub struct Services(BTreeMap<TypeId, Arc<dyn Any + Send + Sync>>);

impl Services {
    pub fn lend<T: Any + Send + Sync>(&mut self, service: T) -> &mut Self {
        self.0.insert(TypeId::of::<T>(), Arc::new(service));
        self
    }

    pub fn get<T: Any>(&self) -> Option<&T> {
        self.0.get(&TypeId::of::<T>())?.downcast_ref()
    }
}

impl std::fmt::Debug for Services {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "Services({})", self.0.len())
    }
}

impl Registrar {
    pub fn planted_rule(&mut self, kind: &str, rule: PlantedRule) -> &mut Self {
        self.planted_rules.push((kind.into(), rule));
        self
    }

    pub fn host_rule(&mut self, kind: &str, rule: HostRule) -> &mut Self {
        self.host_rules.push((kind.into(), rule));
        self
    }

    pub fn issue_rule(&mut self, kind: &str, rule: IssueRule) -> &mut Self {
        self.issue_rules.push((kind.into(), rule));
        self
    }

    pub fn document_rule(&mut self, rule: DocumentRule) -> &mut Self {
        self.document_rules.push(rule);
        self
    }
}

impl Sealed {
    pub fn lend<T: Any + Send + Sync>(mut self, service: T) -> Sealed {
        self.services.lend(service);
        self
    }

    pub fn document_issues(&self, doc: &Value) -> Vec<crate::document::Issue> {
        (self.modules.iter())
            .flat_map(|m| &m.shapes.document_rules)
            .flat_map(|rule| rule(doc))
            .collect()
    }

    pub fn item_rules<'s>(&'s self, full: &str) -> ItemRules<'s> {
        let mut out = ItemRules::default();
        for m in &self.modules {
            let s = &m.shapes;
            out.rules.extend(of_kind(&s.rules, full).map(|r| (m, r)));
            out.planted
                .extend(of_kind(&s.planted_rules, full).map(|r| (m, r)));
            out.host
                .extend(of_kind(&s.host_rules, full).map(|r| (m, r)));
            out.issues.extend(of_kind(&s.issue_rules, full));
            out.costs.extend(of_kind(&s.costs, full));
        }
        out
    }
}

pub(super) fn of_kind<'a, R: Copy>(
    registered: &'a [(String, R)],
    full: &'a str,
) -> impl Iterator<Item = R> + 'a {
    (registered.iter())
        .filter(move |(kind, _)| kind == full)
        .map(|(_, r)| *r)
}

#[derive(Default)]
pub struct ItemRules<'s> {
    rules: Vec<(&'s SealedModule, Rule)>,
    planted: Vec<(&'s SealedModule, PlantedRule)>,
    host: Vec<(&'s SealedModule, HostRule)>,
    issues: Vec<IssueRule>,
    pub costs: Vec<Cost>,
}

impl<'s> ItemRules<'s> {
    pub fn raised(
        &self,
        doc: &Value,
        id: &str,
        item: &Value,
        planted: Option<&str>,
        services: &Services,
    ) -> Vec<(&'s SealedModule, Vec<Raised>)> {
        let rules = (self.rules.iter()).map(|&(m, rule)| (m, rule(doc, id, item)));
        let planted = (self.planted.iter()).map(|&(m, rule)| (m, rule(doc, id, item, planted)));
        let host = (self.host.iter()).map(|&(m, rule)| (m, rule(doc, id, item, services)));
        rules.chain(planted).chain(host).collect()
    }

    pub fn issues(
        &self,
        doc: &Value,
        id: &str,
        item: &Value,
        planted: Option<&str>,
    ) -> Vec<crate::document::Issue> {
        (self.issues.iter())
            .flat_map(|rule| rule(doc, id, item, planted))
            .collect()
    }
}
