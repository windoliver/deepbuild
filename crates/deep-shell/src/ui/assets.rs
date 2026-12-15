// Copyright Zed Industries, Inc.
// Licensed under the Apache License, Version 2.0: http://www.apache.org/licenses/LICENSE-2.0

use std::borrow::Cow;

use super::element::SharedString;

pub trait AssetSource: 'static + Send + Sync {
    fn load(&self, path: &str) -> std::io::Result<Option<Cow<'static, [u8]>>>;

    fn list(&self, path: &str) -> std::io::Result<Vec<SharedString>>;
}

impl AssetSource for () {
    fn load(&self, _: &str) -> std::io::Result<Option<Cow<'static, [u8]>>> {
        Ok(None)
    }

    fn list(&self, _: &str) -> std::io::Result<Vec<SharedString>> {
        Ok(Vec::new())
    }
}
