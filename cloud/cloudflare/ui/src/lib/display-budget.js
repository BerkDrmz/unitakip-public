// Touch input and connection speed are independent.
export function compactDisplay() {
  return window.innerWidth <= 760 || window.matchMedia("(pointer: coarse)").matches;
}

export function conserveData() {
  const net = navigator.connection;
  return !!net?.saveData ||
    ["slow-2g", "2g", "3g"].includes(net?.effectiveType) ||
    (net?.downlink > 0 && net.downlink < 2.5);
}
