// ============================================================
// 掃描輸入元件 (QR Code / 二維碼掃描器通常以鍵盤輸入+Enter模擬)
// ============================================================

/**
 * Attach an Enter-key listener to a text input that simulates a barcode/QR
 * scanner: scanner devices type the decoded text followed by an Enter
 * keystroke. Works identically for manual typing + Enter.
 */
export function bindScanInput(input: HTMLInputElement, onScan: (value: string) => void): void {
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const value = input.value.trim();
      if (value) {
        onScan(value);
        input.value = '';
      }
    }
  });
}

export function renderScanInput(id: string, placeholder = '掃描或輸入序號後按 Enter'): string {
  return `<input id="${id}" type="text" placeholder="${placeholder}" autocomplete="off" />`;
}
