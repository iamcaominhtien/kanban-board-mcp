//! A system the trial does not cover (Windows is a piece of its own): everything says so.

use crate::geometry::Area;
use crate::{Answer, Attached, DesktopMouse, LockCall, LockWay, Place, Signs};

const NOT_HERE: &str = "the trial has no code for this system";

pub fn attach(_window: usize, _area: Area, _place: Place) -> Answer<Attached> {
    Err(NOT_HERE.into())
}

pub fn windows_above(_window: usize) -> Answer<Vec<Area>> {
    Err(NOT_HERE.into())
}

pub fn under_desktop(_window: usize) -> Answer<bool> {
    Ok(false)
}

pub fn raise(_window: usize) -> Answer<()> {
    Ok(())
}

pub fn lift(_window: usize) -> Answer<()> {
    Ok(())
}

pub fn shown(_window: usize) -> Answer<bool> {
    Err(NOT_HERE.into())
}

pub fn signs(_display: Area) -> Answer<Signs> {
    Err(NOT_HERE.into())
}

pub fn watch_mouse(_send: Box<dyn Fn(DesktopMouse)>) -> Answer<bool> {
    Err(NOT_HERE.into())
}

pub fn unwatch_mouse() {}

pub fn lock_calls() -> Vec<LockCall> {
    Vec::new()
}

pub fn lock_show(_window: usize, _way: LockWay, _seconds: f64) -> Answer<()> {
    Err(NOT_HERE.into())
}

pub fn lock_hide() {}
