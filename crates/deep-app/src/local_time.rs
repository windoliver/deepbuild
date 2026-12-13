pub(crate) struct LocalTime {
    pub(crate) day: i64,
    hour: i32,
    minute: i32,
    pub(crate) weekday_from_monday: usize,
}

impl LocalTime {
    pub(crate) fn clock(&self) -> String {
        format!("{:02}:{:02}", self.hour, self.minute)
    }
}

pub(crate) fn local(ms: u64) -> Option<LocalTime> {
    let seconds = libc::time_t::try_from(ms / 1000).ok()?;
    let mut tm: libc::tm = unsafe { std::mem::zeroed() };
    #[cfg(unix)]
    let read = !unsafe { libc::localtime_r(&seconds, &mut tm) }.is_null();
    #[cfg(windows)]
    let read = unsafe { libc::localtime_s(&mut tm, &seconds) } == 0;
    read.then(|| LocalTime {
        day: days_from_civil(
            i64::from(tm.tm_year) + 1900,
            i64::from(tm.tm_mon) + 1,
            i64::from(tm.tm_mday),
        ),
        hour: tm.tm_hour,
        minute: tm.tm_min,
        weekday_from_monday: ((tm.tm_wday + 6) % 7) as usize,
    })
}

fn days_from_civil(year: i64, month: i64, day: i64) -> i64 {
    let year = if month <= 2 { year - 1 } else { year };
    let era = year.div_euclid(400);
    let year_of_era = year - era * 400;
    let day_of_year = (153 * (month + if month > 2 { -3 } else { 9 }) + 2) / 5 + day - 1;
    let day_of_era = year_of_era * 365 + year_of_era / 4 - year_of_era / 100 + day_of_year;
    era * 146_097 + day_of_era - 719_468
}
