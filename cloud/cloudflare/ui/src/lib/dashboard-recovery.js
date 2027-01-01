// Yalnızca panel okuması. Kısmi bir ağ geçidi yanıtıyla son iyi paneli değiştirme.
export function validDashboard(data) {
  return typeof data?.armed === "boolean" && typeof data?.profile?.email === "string" &&
    ["platforms", "sites", "activity", "tasks"].every(key => Array.isArray(data[key]));
}

export function dashboardDelay(failures, checking, idle) {
  if (failures) return Math.min(300000, 8000 * 2 ** Math.min(failures - 1, 6));
  return checking ? 3000 : idle ? 300000 : 60000;
}

// Zamanlayıcı ve yeniden dene düğmeleri aynı okumayı bekler. Yazma öncesi
// başlayan bir istek yeni kaydı, 401 öncesindeki ise oturum kaybını doğrulamaz.
export function createDashboardRefresh(read) {
  let current;
  return (signal, reason = "read") => {
    if (signal?.aborted) return;
    if (current && !current.signal?.aborted &&
        (reason === "read" || (reason === "session" && current.reason === "session"))) {
      return current.promise;
    }
    const request = { signal, reason };
    current = request;
    request.promise = read(signal).finally(() => {
      if (current === request) current = null;
    });
    return request.promise;
  };
}
