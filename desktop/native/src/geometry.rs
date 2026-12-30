//! Rectangles, and how much of one is hidden by others. No system call, so it is tested on every system.

/// A rectangle with its origin at the top left, in the unit its caller uses (points on macOS, pixels on X11).
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Area {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

impl Area {
    /// Makes a rectangle from its top left corner and its size.
    pub fn new(x: f64, y: f64, width: f64, height: f64) -> Self {
        Self {
            x,
            y,
            width,
            height,
        }
    }

    fn right(&self) -> f64 {
        self.x + self.width
    }

    fn bottom(&self) -> f64 {
        self.y + self.height
    }

    fn size(&self) -> f64 {
        self.width.max(0.0) * self.height.max(0.0)
    }

    /// Returns true when this rectangle hides `other` completely, one unit of rounding allowed on each side.
    pub fn covers(&self, other: &Area) -> bool {
        self.x <= other.x + 1.0
            && self.y <= other.y + 1.0
            && self.right() >= other.right() - 1.0
            && self.bottom() >= other.bottom() - 1.0
    }

    /// Returns the parts of this rectangle that `cover` leaves visible, at most four.
    fn without(&self, cover: &Area) -> Vec<Area> {
        let left = self.x.max(cover.x);
        let top = self.y.max(cover.y);
        let right = self.right().min(cover.right());
        let bottom = self.bottom().min(cover.bottom());
        if left >= right || top >= bottom {
            return vec![*self];
        }
        [
            Area::new(self.x, self.y, self.width, top - self.y),
            Area::new(self.x, bottom, self.width, self.bottom() - bottom),
            Area::new(self.x, top, left - self.x, bottom - top),
            Area::new(right, top, self.right() - right, bottom - top),
        ]
        .into_iter()
        .filter(|part| part.size() > 0.0)
        .collect()
    }
}

/// Returns how much of `area` the rectangles hide together, from 0 (nothing) to 1 (all). An empty area counts as hidden.
pub fn covered(area: Area, covers: &[Area]) -> f64 {
    if area.size() <= 0.0 {
        return 1.0;
    }
    let mut visible = vec![area];
    for cover in covers {
        visible = visible
            .iter()
            .flat_map(|part| part.without(cover))
            .collect();
    }
    1.0 - visible.iter().map(Area::size).sum::<f64>() / area.size()
}

#[cfg(test)]
mod tests {
    use super::*;

    const SCREEN: Area = Area {
        x: 0.0,
        y: 0.0,
        width: 100.0,
        height: 100.0,
    };

    #[test]
    fn nothing_above_hides_nothing() {
        assert_eq!(covered(SCREEN, &[]), 0.0);
        assert_eq!(covered(SCREEN, &[Area::new(200.0, 0.0, 50.0, 50.0)]), 0.0);
    }

    #[test]
    fn overlapping_windows_count_once() {
        let half = Area::new(0.0, 0.0, 50.0, 100.0);
        let middle = Area::new(25.0, 0.0, 50.0, 100.0);
        assert_eq!(covered(SCREEN, &[half, half]), 0.5);
        assert_eq!(covered(SCREEN, &[half, middle]), 0.75);
    }

    #[test]
    fn a_window_in_the_middle_leaves_its_frame_visible() {
        assert_eq!(
            covered(SCREEN, &[Area::new(10.0, 10.0, 80.0, 80.0)]),
            1.0 - 0.36
        );
    }

    #[test]
    fn a_window_larger_than_the_screen_hides_all_of_it() {
        assert_eq!(
            covered(SCREEN, &[Area::new(-10.0, -10.0, 500.0, 500.0)]),
            1.0
        );
    }

    #[test]
    fn two_windows_side_by_side_hide_all_of_it() {
        let left = Area::new(0.0, 0.0, 60.0, 100.0);
        let right = Area::new(60.0, 0.0, 40.0, 100.0);
        assert_eq!(covered(SCREEN, &[left, right]), 1.0);
    }

    #[test]
    fn an_empty_area_has_nothing_to_show() {
        assert_eq!(covered(Area::new(0.0, 0.0, 0.0, 100.0), &[]), 1.0);
    }

    #[test]
    fn covers_allows_one_unit_of_rounding() {
        assert!(Area::new(0.5, 0.0, 99.0, 100.0).covers(&SCREEN));
        assert!(!Area::new(0.0, 24.0, 100.0, 76.0).covers(&SCREEN));
    }
}
