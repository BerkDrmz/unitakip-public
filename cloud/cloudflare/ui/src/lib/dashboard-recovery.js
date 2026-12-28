// Yalnızca panel okuması. Kısmi bir ağ geçidi yanıtıyla son iyi paneli değiştirme.
export function validDashboard(data) {
  return typeof data?.armed === "boolean" && typeof data?.profile?.email === "string" &&
    ["platforms", "sites", "activity", "tasks"].every(key => Array.isArray(data[key]));
}

export function dashboardDelay(failures, checking, idle) {
  if (failures) return Math.min(300000, 8000 * 2 ** Math.min(failures - 1, 6));
  return checking ? 3000 : idle ? 300000 : 60000;
}
