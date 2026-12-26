export function downloadCsv(name, rows) {
  const cell = (v) => {
    let value = String(v ?? "");
    if (typeof v === "string" && /^\s*[=+@-]/.test(value)) value = "'" + value;
    return '"' + value.replaceAll('"', '""') + '"';
  };
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob(["\ufeff", rows.map((r) => r.map(cell).join(";")).join("\r\n")], {
      type: "text/csv;charset=utf-8",
    }),
  );
  a.download = name + ".csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
