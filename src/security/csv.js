export function csvCell(input) {
  const getCellText = () => {
    if (input == null) {
      return '';
    }
    if (Array.isArray(input)) {
      return input.join('; ');
    }

    return String(input);
  };

  let value = getCellText();
  if (/^[\s\u0000-\u001f]*[=+\-@]/.test(value)) {
    value = "'" + value;
  }

  return `"${value.replaceAll('"', '""')}"`;
}
