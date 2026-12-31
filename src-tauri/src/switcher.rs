use serde::Serialize;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindowBuilder};

#[cfg(windows)]
use windows::core::{BOOL, PWSTR};
#[cfg(windows)]
use windows::Win32::Foundation::{CloseHandle, HWND, LPARAM, RECT, WPARAM};
#[cfg(windows)]
use windows::Win32::Graphics::Gdi::{
    CreateCompatibleDC, CreateDIBSection, DeleteDC, DeleteObject, GetDC, GetDIBits, GetObjectW,
    ReleaseDC, SelectObject, SetStretchBltMode, StretchBlt, BITMAP, BITMAPINFO, BITMAPINFOHEADER,
    BI_RGB, DIB_RGB_COLORS, HALFTONE, SRCCOPY,
};
#[cfg(windows)]
use windows::Win32::Storage::FileSystem::FILE_FLAGS_AND_ATTRIBUTES;
#[cfg(windows)]
use windows::Win32::Storage::Xps::{PrintWindow, PRINT_WINDOW_FLAGS};
#[cfg(windows)]
use windows::Win32::System::Threading::{
    OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32,
    PROCESS_QUERY_LIMITED_INFORMATION,
};
#[cfg(windows)]
use windows::Win32::UI::Input::KeyboardAndMouse::{
    RegisterHotKey, UnregisterHotKey, MOD_ALT, MOD_CONTROL, MOD_NOREPEAT, MOD_SHIFT,
};
#[cfg(windows)]
use windows::Win32::UI::Shell::{SHGetFileInfoW, SHFILEINFOW, SHGFI_ICON, SHGFI_LARGEICON};
#[cfg(windows)]
use windows::Win32::UI::WindowsAndMessaging::{
    BringWindowToTop, DestroyIcon, EnumWindows, GetClassNameW, GetForegroundWindow, GetIconInfo,
    GetMessageW, GetWindowLongW, GetWindowRect, GetWindowTextW, GetWindowThreadProcessId,
    IsIconic, IsWindowVisible, PostMessageW, SetForegroundWindow, ShowWindow, GWL_EXSTYLE,
    ICONINFO, MSG, SW_MINIMIZE, SW_RESTORE, WM_CLOSE, WM_HOTKEY, WS_EX_TOOLWINDOW,
};

#[derive(Serialize, Clone)]
pub struct OpenWindowCard {
    pub hwnd: isize,
    pub title: String,
    pub app_name: String,
    pub is_minimized: bool,
    pub is_active: bool,
    pub preview_data_url: Option<String>,
    pub icon_data_url: Option<String>,
}

#[cfg(windows)]
fn base64_encode(data: &[u8]) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(((data.len() + 2) / 3) * 4);
    for chunk in data.chunks(3) {
        let b0 = chunk[0] as u32;
        let b1 = if chunk.len() > 1 { chunk[1] as u32 } else { 0 };
        let b2 = if chunk.len() > 2 { chunk[2] as u32 } else { 0 };
        let n = (b0 << 16) | (b1 << 8) | b2;
        out.push(TABLE[((n >> 18) & 63) as usize] as char);
        out.push(TABLE[((n >> 12) & 63) as usize] as char);
        out.push(if chunk.len() > 1 {
            TABLE[((n >> 6) & 63) as usize] as char
        } else {
            '='
        });
        out.push(if chunk.len() > 2 {
            TABLE[(n & 63) as usize] as char
        } else {
            '='
        });
    }
    out
}

#[cfg(windows)]
fn friendly_app_name(exe_name: &str) -> String {
    let stem = exe_name
        .trim_end_matches(".exe")
        .trim_end_matches(".EXE");
    match stem.to_lowercase().as_str() {
        "explorer" => "File Explorer".into(),
        "code" => "VS Code".into(),
        "chrome" => "Google Chrome".into(),
        "msedge" => "Microsoft Edge".into(),
        "brave" => "Brave".into(),
        "firefox" => "Firefox".into(),
        "windowsterminal" | "wt" => "Terminal".into(),
        "powershell" | "pwsh" => "PowerShell".into(),
        "notepad" => "Notepad".into(),
        "spotify" => "Spotify".into(),
        "discord" => "Discord".into(),
        "applicationframehost" => "Windows App".into(),
        _ => {
            let mut chars = stem.chars();
            match chars.next() {
                Some(first) => format!("{}{}", first.to_uppercase(), chars.as_str()),
                None => "App".into(),
            }
        }
    }
}

#[cfg(windows)]
fn extract_exe_icon_data_url(exe_path: &str) -> Option<String> {
    let wide: Vec<u16> = exe_path.encode_utf16().chain(Some(0)).collect();
    let mut shfi = SHFILEINFOW::default();
    let res = unsafe {
        SHGetFileInfoW(
            windows::core::PCWSTR(wide.as_ptr()),
            FILE_FLAGS_AND_ATTRIBUTES(0),
            Some(&mut shfi),
            std::mem::size_of::<SHFILEINFOW>() as u32,
            SHGFI_ICON | SHGFI_LARGEICON,
        )
    };
    if res == 0 || shfi.hIcon.is_invalid() {
        return None;
    }

    let mut icon_info = ICONINFO::default();
    if unsafe { GetIconInfo(shfi.hIcon, &mut icon_info) }.is_err() {
        unsafe {
            let _ = DestroyIcon(shfi.hIcon);
        }
        return None;
    }

    let mut bmp_info = BITMAP::default();
    let got_obj = unsafe {
        GetObjectW(
            icon_info.hbmColor.into(),
            std::mem::size_of::<BITMAP>() as i32,
            Some(&mut bmp_info as *mut BITMAP as *mut _),
        )
    };

    let mut result = None;
    if got_obj > 0 && bmp_info.bmWidth > 0 && bmp_info.bmHeight > 0 {
        let w = bmp_info.bmWidth;
        let h = bmp_info.bmHeight;
        let screen_dc = unsafe { GetDC(None) };
        if !screen_dc.is_invalid() {
            let mut bmi = BITMAPINFO {
                bmiHeader: BITMAPINFOHEADER {
                    biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
                    biWidth: w,
                    biHeight: h,
                    biPlanes: 1,
                    biBitCount: 32,
                    biCompression: BI_RGB.0,
                    ..Default::default()
                },
                ..Default::default()
            };
            let pixel_len = (w * h * 4) as usize;
            let mut pixels = vec![0u8; pixel_len];
            let scanlines = unsafe {
                GetDIBits(
                    screen_dc,
                    icon_info.hbmColor,
                    0,
                    h as u32,
                    Some(pixels.as_mut_ptr() as *mut _),
                    &mut bmi,
                    DIB_RGB_COLORS,
                )
            };
            unsafe {
                let _ = ReleaseDC(None, screen_dc);
            }
            if scanlines > 0 {
                let file_size = (54 + pixel_len) as u32;
                let mut bmp = Vec::with_capacity(file_size as usize);
                bmp.extend_from_slice(b"BM");
                bmp.extend_from_slice(&file_size.to_le_bytes());
                bmp.extend_from_slice(&0u32.to_le_bytes());
                bmp.extend_from_slice(&54u32.to_le_bytes());
                bmp.extend_from_slice(&40u32.to_le_bytes());
                bmp.extend_from_slice(&w.to_le_bytes());
                bmp.extend_from_slice(&h.to_le_bytes());
                bmp.extend_from_slice(&1u16.to_le_bytes());
                bmp.extend_from_slice(&32u16.to_le_bytes());
                bmp.extend_from_slice(&0u32.to_le_bytes());
                bmp.extend_from_slice(&(pixel_len as u32).to_le_bytes());
                bmp.extend_from_slice(&0u32.to_le_bytes());
                bmp.extend_from_slice(&0u32.to_le_bytes());
                bmp.extend_from_slice(&0u32.to_le_bytes());
                bmp.extend_from_slice(&0u32.to_le_bytes());
                bmp.extend_from_slice(&pixels);
                result = Some(format!("data:image/bmp;base64,{}", base64_encode(&bmp)));
            }
        }
    }

    unsafe {
        if !icon_info.hbmColor.is_invalid() {
            let _ = DeleteObject(icon_info.hbmColor.into());
        }
        if !icon_info.hbmMask.is_invalid() {
            let _ = DeleteObject(icon_info.hbmMask.into());
        }
        let _ = DestroyIcon(shfi.hIcon);
    }

    result
}

#[cfg(windows)]
fn get_process_info(hwnd: HWND) -> (String, Option<String>) {
    let mut pid = 0u32;
    unsafe {
        GetWindowThreadProcessId(hwnd, Some(&mut pid));
        if pid == 0 {
            return ("App".into(), None);
        }
        let Ok(handle) = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) else {
            return ("App".into(), None);
        };
        let mut buf = [0u16; 260];
        let mut len = buf.len() as u32;
        let ok = QueryFullProcessImageNameW(
            handle,
            PROCESS_NAME_WIN32,
            PWSTR(buf.as_mut_ptr()),
            &mut len,
        );
        let _ = CloseHandle(handle);
        if ok.is_ok() && len > 0 {
            let full = String::from_utf16_lossy(&buf[..len as usize]);
            let file = full.split(['\\', '/']).last().unwrap_or("App");
            let icon = extract_exe_icon_data_url(&full);
            return (friendly_app_name(file), icon);
        }
    }
    ("App".into(), None)
}

#[cfg(windows)]
fn capture_window_thumbnail(hwnd: HWND) -> Option<String> {
    unsafe {
        if IsIconic(hwnd).as_bool() {
            return None;
        }
        let mut rect = RECT::default();
        if GetWindowRect(hwnd, &mut rect).is_err() {
            return None;
        }
        let src_w = rect.right - rect.left;
        let src_h = rect.bottom - rect.top;
        if src_w < 80 || src_h < 60 {
            return None;
        }

        let dst_w: i32 = 300;
        let dst_h: i32 = ((dst_w as f64 * (src_h as f64 / src_w as f64)).round() as i32)
            .clamp(120, 210);

        let screen_dc = GetDC(None);
        if screen_dc.is_invalid() {
            return None;
        }
        let src_dc = CreateCompatibleDC(Some(screen_dc));
        let dst_dc = CreateCompatibleDC(Some(screen_dc));
        if src_dc.is_invalid() || dst_dc.is_invalid() {
            if !src_dc.is_invalid() {
                let _ = DeleteDC(src_dc);
            }
            if !dst_dc.is_invalid() {
                let _ = DeleteDC(dst_dc);
            }
            let _ = ReleaseDC(None, screen_dc);
            return None;
        }

        let src_bmi = BITMAPINFO {
            bmiHeader: BITMAPINFOHEADER {
                biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
                biWidth: src_w,
                biHeight: -src_h,
                biPlanes: 1,
                biBitCount: 32,
                biCompression: BI_RGB.0,
                ..Default::default()
            },
            ..Default::default()
        };
        let mut src_bits: *mut core::ffi::c_void = std::ptr::null_mut();
        let Ok(src_bmp) = CreateDIBSection(
            Some(screen_dc),
            &src_bmi,
            DIB_RGB_COLORS,
            &mut src_bits,
            None,
            0,
        ) else {
            let _ = DeleteDC(src_dc);
            let _ = DeleteDC(dst_dc);
            let _ = ReleaseDC(None, screen_dc);
            return None;
        };

        let dst_bmi = BITMAPINFO {
            bmiHeader: BITMAPINFOHEADER {
                biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
                biWidth: dst_w,
                biHeight: dst_h, // bottom-up standard BMP
                biPlanes: 1,
                biBitCount: 32,
                biCompression: BI_RGB.0,
                ..Default::default()
            },
            ..Default::default()
        };
        let mut dst_bits: *mut core::ffi::c_void = std::ptr::null_mut();
        let Ok(dst_bmp) = CreateDIBSection(
            Some(screen_dc),
            &dst_bmi,
            DIB_RGB_COLORS,
            &mut dst_bits,
            None,
            0,
        ) else {
            let _ = DeleteObject(src_bmp.into());
            let _ = DeleteDC(src_dc);
            let _ = DeleteDC(dst_dc);
            let _ = ReleaseDC(None, screen_dc);
            return None;
        };

        let old_src = SelectObject(src_dc, src_bmp.into());
        let old_dst = SelectObject(dst_dc, dst_bmp.into());

        // PW_RENDERFULLCONTENT = 2 captures modern DWM/DirectComposition apps cleanly
        let printed = PrintWindow(hwnd, src_dc, PRINT_WINDOW_FLAGS(2)).as_bool()
            || PrintWindow(hwnd, src_dc, PRINT_WINDOW_FLAGS(0)).as_bool();

        let mut result_url = None;
        if printed && !dst_bits.is_null() {
            let _ = SetStretchBltMode(dst_dc, HALFTONE);
            let ok = StretchBlt(
                dst_dc,
                0,
                0,
                dst_w,
                dst_h,
                Some(src_dc),
                0,
                0,
                src_w,
                src_h,
                SRCCOPY,
            )
            .as_bool();

            if ok {
                let pixel_bytes_len = (dst_w * dst_h * 4) as usize;
                let pixels = std::slice::from_raw_parts(dst_bits as *const u8, pixel_bytes_len);

                // Build minimal 54-byte BMP header + pixel buffer
                let file_size = (54 + pixel_bytes_len) as u32;
                let mut bmp = Vec::with_capacity(file_size as usize);
                bmp.extend_from_slice(b"BM");
                bmp.extend_from_slice(&file_size.to_le_bytes());
                bmp.extend_from_slice(&0u32.to_le_bytes());
                bmp.extend_from_slice(&54u32.to_le_bytes());
                bmp.extend_from_slice(&40u32.to_le_bytes());
                bmp.extend_from_slice(&dst_w.to_le_bytes());
                bmp.extend_from_slice(&dst_h.to_le_bytes());
                bmp.extend_from_slice(&1u16.to_le_bytes());
                bmp.extend_from_slice(&32u16.to_le_bytes());
                bmp.extend_from_slice(&0u32.to_le_bytes());
                bmp.extend_from_slice(&(pixel_bytes_len as u32).to_le_bytes());
                bmp.extend_from_slice(&0u32.to_le_bytes());
                bmp.extend_from_slice(&0u32.to_le_bytes());
                bmp.extend_from_slice(&0u32.to_le_bytes());
                bmp.extend_from_slice(&0u32.to_le_bytes());
                bmp.extend_from_slice(pixels);

                result_url = Some(format!("data:image/bmp;base64,{}", base64_encode(&bmp)));
            }
        }

        let _ = SelectObject(src_dc, old_src);
        let _ = SelectObject(dst_dc, old_dst);
        let _ = DeleteObject(src_bmp.into());
        let _ = DeleteObject(dst_bmp.into());
        let _ = DeleteDC(src_dc);
        let _ = DeleteDC(dst_dc);
        let _ = ReleaseDC(None, screen_dc);

        result_url
    }
}

#[cfg(windows)]
struct EnumCtx {
    fg_hwnd: isize,
    capture_allowed: bool,
    cards: Vec<OpenWindowCard>,
}

#[cfg(windows)]
unsafe extern "system" fn enum_switcher_cb(hwnd: HWND, lparam: LPARAM) -> BOOL {
    if !IsWindowVisible(hwnd).as_bool() {
        return BOOL(1);
    }
    let ex_style = GetWindowLongW(hwnd, GWL_EXSTYLE) as u32;
    if (ex_style & WS_EX_TOOLWINDOW.0) != 0 {
        return BOOL(1);
    }

    let mut title_buf = [0u16; 256];
    let t_len = GetWindowTextW(hwnd, &mut title_buf);
    if t_len <= 0 {
        return BOOL(1);
    }
    let title = String::from_utf16_lossy(&title_buf[..t_len as usize]);

    // Skip DEXOS overlay windows (except main Hub)
    if matches!(
        title.as_str(),
        "DEXOS Motion Island" | "DEXOS Liquid Dock" | "DEXOS Task Switcher"
    ) {
        return BOOL(1);
    }

    let mut cls = [0u16; 64];
    let c_len = GetClassNameW(hwnd, &mut cls);
    let class_name = if c_len > 0 {
        String::from_utf16_lossy(&cls[..c_len as usize])
    } else {
        String::new()
    };
    if matches!(
        class_name.as_str(),
        "Progman"
            | "WorkerW"
            | "Shell_TrayWnd"
            | "Shell_SecondaryTrayWnd"
            | "Windows.UI.Core.CoreWindow"
            | "ForegroundStaging"
    ) {
        return BOOL(1);
    }

    let mut rect = RECT::default();
    if !IsIconic(hwnd).as_bool() && GetWindowRect(hwnd, &mut rect).is_ok() {
        if (rect.right - rect.left) < 160 || (rect.bottom - rect.top) < 100 {
            return BOOL(1);
        }
    }

    let raw = hwnd.0 as isize;
    let ctx = &mut *(lparam.0 as *mut EnumCtx);
    if ctx.cards.len() >= 16 {
        return BOOL(0);
    }

    let (app_name, icon_data_url) = get_process_info(hwnd);
    let is_minimized = IsIconic(hwnd).as_bool();
    let preview_data_url = if ctx.capture_allowed {
        capture_window_thumbnail(hwnd)
    } else {
        None
    };

    ctx.cards.push(OpenWindowCard {
        hwnd: raw,
        title,
        app_name,
        is_minimized,
        is_active: raw == ctx.fg_hwnd,
        preview_data_url,
        icon_data_url,
    });

    BOOL(1)
}

#[tauri::command]
pub async fn list_open_windows(app: AppHandle) -> Vec<OpenWindowCard> {
    let capture_allowed = crate::security::is_permission_granted(&app, "window_capture");
    #[cfg(windows)]
    {
        let fg = unsafe { GetForegroundWindow() }.0 as isize;
        let mut ctx = EnumCtx {
            fg_hwnd: fg,
            capture_allowed,
            cards: Vec::new(),
        };
        unsafe {
            let _ = EnumWindows(Some(enum_switcher_cb), LPARAM(&mut ctx as *mut _ as isize));
        }
        ctx.cards
    }
    #[cfg(not(windows))]
    {
        let _ = capture_allowed;
        Vec::new()
    }
}

#[tauri::command]
pub fn activate_window(app: AppHandle, hwnd: isize) -> bool {
    close_task_switcher(app);
    #[cfg(windows)]
    {
        let h = HWND(hwnd as *mut core::ffi::c_void);
        unsafe {
            if IsIconic(h).as_bool() {
                let _ = ShowWindow(h, SW_RESTORE);
            }
            let _ = BringWindowToTop(h);
            return SetForegroundWindow(h).as_bool();
        }
    }
    #[cfg(not(windows))]
    {
        let _ = hwnd;
        false
    }
}

#[tauri::command]
pub fn close_external_window(hwnd: isize) -> bool {
    #[cfg(windows)]
    {
        let h = HWND(hwnd as *mut core::ffi::c_void);
        unsafe { PostMessageW(Some(h), WM_CLOSE, WPARAM(0), LPARAM(0)).is_ok() }
    }
    #[cfg(not(windows))]
    {
        let _ = hwnd;
        false
    }
}

#[tauri::command]
pub fn toggle_minimize_external_window(hwnd: isize) -> bool {
    #[cfg(windows)]
    {
        let h = HWND(hwnd as *mut core::ffi::c_void);
        unsafe {
            let is_min = IsIconic(h).as_bool();
            let _ = ShowWindow(h, if is_min { SW_RESTORE } else { SW_MINIMIZE });
            !is_min
        }
    }
    #[cfg(not(windows))]
    {
        let _ = hwnd;
        false
    }
}

#[tauri::command]
pub fn open_task_switcher(app: AppHandle) -> bool {
    if let Some(existing) = app.get_webview_window("switcher") {
        let _ = existing.show();
        let _ = existing.set_focus();
        return true;
    }

    let (x, y, w, h) = app
        .get_webview_window("main")
        .and_then(|m| m.primary_monitor().ok().flatten())
        .map(|mon| {
            let sc = mon.scale_factor();
            (
                mon.position().x as f64 / sc,
                mon.position().y as f64 / sc,
                mon.size().width as f64 / sc,
                mon.size().height as f64 / sc,
            )
        })
        .unwrap_or((0.0, 0.0, 1280.0, 720.0));

    let Ok(win) = WebviewWindowBuilder::new(
        &app,
        "switcher",
        WebviewUrl::App("/?view=switcher".into()),
    )
    .title("DEXOS Task Switcher")
    .position(x, y)
    .inner_size(w, h)
    .decorations(false)
    .transparent(true)
    .always_on_top(true)
    .skip_taskbar(true)
    .resizable(false)
    .shadow(false)
    .build()
    else {
        return false;
    };

    let _ = win.set_focus();
    true
}

#[tauri::command]
pub fn close_task_switcher(app: AppHandle) {
    if let Some(win) = app.get_webview_window("switcher") {
        let _ = win.close();
    }
}

pub fn start_switcher_hotkey_listener(app: AppHandle) {
    #[cfg(windows)]
    std::thread::spawn(move || unsafe {
        // ID 1: Alt+Q, ID 2: Ctrl+Space, ID 3: Ctrl+Shift+Space
        let ok_alt_q = RegisterHotKey(None, 1, MOD_ALT | MOD_NOREPEAT, 0x51).is_ok();
        let ok_ctrl_space = RegisterHotKey(None, 2, MOD_CONTROL | MOD_NOREPEAT, 0x20).is_ok();
        let ok_ctrl_shift_space =
            RegisterHotKey(None, 3, MOD_CONTROL | MOD_SHIFT | MOD_NOREPEAT, 0x20).is_ok();

        if !ok_alt_q && !ok_ctrl_space && !ok_ctrl_shift_space {
            return;
        }

        let mut msg = MSG::default();
        while GetMessageW(&mut msg, None, 0, 0).as_bool() {
            if msg.message == WM_HOTKEY {
                let id = msg.wParam.0;
                if let Some(win) = app.get_webview_window("switcher") {
                    match id {
                        1 => close_task_switcher(app.clone()),
                        2 => {
                            let _ = win.emit("switcher-step", 1i32);
                        }
                        3 => {
                            let _ = win.emit("switcher-step", -1i32);
                        }
                        _ => {}
                    }
                } else if matches!(id, 1 | 2 | 3) {
                    open_task_switcher(app.clone());
                }
            }
            std::thread::sleep(Duration::from_millis(5));
        }

        if ok_alt_q {
            let _ = UnregisterHotKey(None, 1);
        }
        if ok_ctrl_space {
            let _ = UnregisterHotKey(None, 2);
        }
        if ok_ctrl_shift_space {
            let _ = UnregisterHotKey(None, 3);
        }
    });

    #[cfg(not(windows))]
    {
        let _ = app;
    }
}
