/** Trình duyệt và hệ điều hành đoán từ User-Agent, chỉ để hiển thị ở nhật ký và danh sách thiết bị. */
export function clientInfoOf(userAgent: string) {
  const browser = /Edg\//.test(userAgent) ? 'Edge' : /OPR\//.test(userAgent) ? 'Opera' : /coc_coc/i.test(userAgent) ? 'Cốc Cốc' : /Firefox\//.test(userAgent) ? 'Firefox' : /Chrome\//.test(userAgent) ? 'Chrome' : /Safari\//.test(userAgent) ? 'Safari' : '';
  const os = /Windows/.test(userAgent) ? 'Windows' : /Android/.test(userAgent) ? 'Android' : /iPhone|iPad/.test(userAgent) ? 'iOS' : /Mac OS X/.test(userAgent) ? 'macOS' : /Linux/.test(userAgent) ? 'Linux' : '';
  return { browser, os };
}
