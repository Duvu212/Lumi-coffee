import QR from "./qr/index.js";
const field = (id, v) => id + String(v.length).padStart(2, "0") + v;
export function makeQR({ bin, account }, total, ref) {
  const bank = field("00", bin) + field("01", account);
  const info = "0010A000000727" + field("01", bank) + "0208QRIBFTTA";
  const raw =
    "000201010212" +
    field("38", info) +
    "5303704" +
    field("54", String(total)) +
    "5802VN" +
    field("62", field("08", ref)) +
    "6304";
  let crc = 65535;
  for (const c of raw) {
    crc ^= c.charCodeAt(0) << 8;
    for (let k = 0; k < 8; k++)
      crc = ((crc << 1) ^ (crc & 32768 ? 0x1021 : 0)) & 65535;
  }
  const code = new QR(-1, 1);
  code.addData(raw + crc.toString(16).toUpperCase().padStart(4, "0"));
  code.make();
  return code.modules;
}
