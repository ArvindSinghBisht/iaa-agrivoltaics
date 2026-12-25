document.getElementById("open-tabs").onclick = () => {
  for (const theme of ["field", "cartograph", "ledger", "daylight"]) {
    window.open("/portal/index.html?theme=" + theme, "_blank");
  }
};
