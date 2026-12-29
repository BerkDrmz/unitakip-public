export const ACTIVITY_TABS = [["all", "Tümü"], ["grade", "Notlar"], ["exam", "Sınavlar"], ["material", "Dosyalar"], ["system", "Sistem"]];
export const inTab = (e, tab) => tab === "all" || (tab === "system" ? e.platform === "system" || e.type === "notice" || e.type === "test" : e.category === tab);
