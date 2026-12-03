use super::*;

const ID: &str = "#4471.e7ef9eb0";

fn page_filled_with(byte: u8) -> Vec<u8> {
    vec![byte; PAGE as usize]
}

#[test]
fn a_page_written_after_memory_grow_merges_into_an_earlier_whole_memory_without_a_panic_and_restores_bit_exact() {
    let earlier = Memory::Whole(page_filled_with(0x11));
    let later = Memory::Pages(BTreeMap::from([(1u32, page_filled_with(0x22))]));
    let merged = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| merge(Some(earlier), later)));
    let Ok(merged) = merged else {
        panic!("{ID}: merging a later checkpoint's page 1 into an earlier one-page whole memory panicked; expected 0 panics");
    };
    let Memory::Whole(bytes) = merged else {
        panic!("{ID}: the merge dropped the earlier checkpoint's whole memory; expected a whole memory of 2 pages");
    };
    assert_eq!(bytes.len() as u64, 2 * PAGE, "{ID}: the merged memory holds both pages");
    let page = PAGE as usize;
    assert!(bytes[..page].iter().all(|b| *b == 0x11), "{ID}: page 0 is the earlier checkpoint's, bit-exact");
    assert!(bytes[page..].iter().all(|b| *b == 0x22), "{ID}: page 1 is the later checkpoint's grown page, bit-exact");
}
