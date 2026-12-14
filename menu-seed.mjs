const rows = `Cà phê đen|22000|Đá,Nóng
Cà phê sữa|25000|Đá,Nóng
Bạc xỉu|29000|Đá,Nóng
Cà phê muối|32000
Cà phê cốt dừa|39000
Cà phê kem cheese|37000
Americano|32000|Truyền thống,Cam,Đào
Latte|39000
Cappuccino|39000
Trà đào cam sả|35000
Trà vải hoa hồng|39000
Trà ổi hồng|35000
Trà dâu tằm|35000
Hồng trà kem cheese|35000
Trà Oolong kem cheese|37000
Lục trà lài kem cheese|35000
Matcha latte|39000
Matcha kem cheese|45000
Trà sữa truyền thống|29000
Trà sữa Oolong nướng|35000
Trà sữa matcha|39000
Trà sữa socola|35000
Bánh croissant|29000|Truyền thống,Trứng muối,Socola
Bánh tiramisu|39000|Cacao,Matcha
Bánh mousse|39000|Chanh dây,Việt quất,Dâu
Bánh su kem|19000|Vỏ giòn,Vỏ mềm
Hướng dương|20000|Truyền thống,Óc chó
Khô gà lá chanh|35000|Dĩa vừa,Dĩa lớn +15000
Khô bò vắt chanh|49000|Miếng,Sợi
Trân châu trắng|6000
Trân châu đường đen|6000
Thạch trái cây|6000
Kem cheese|10000`;
export const menuSeed = rows.split("\n").map((r, i) => {
  const [name, p, options = ""] = r.split("|");
  return {
    id: String(i + 1),
    name,
    price: +p,
    options,
    group: i < 9 ? 0 : i < 13 ? 1 : i < 22 ? 2 : i < 29 ? 3 : 4,
    hit: [3, 9].includes(i),
    active: true,
    photo: i + 1,
  };
});
