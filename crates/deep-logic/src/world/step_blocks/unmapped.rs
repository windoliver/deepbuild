pub(crate) enum File {}

impl File {
    pub(crate) fn new(_len: usize) -> Result<File, String> {
        Err("copy_on_write maps a file over a block's memory, which Windows can't: run its blocks one_instance".into())
    }

    pub(crate) fn len(&self) -> usize {
        match *self {}
    }

    pub(crate) fn bytes(&self) -> &[u8] {
        match *self {}
    }

    pub(crate) fn bytes_mut(&mut self) -> &mut [u8] {
        match *self {}
    }

    pub(crate) fn lay_over(&self, _memory: &mut [u8]) -> Result<(), String> {
        match *self {}
    }
}
