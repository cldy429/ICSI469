// Frame arrival, model results and floor mapping are separate stages. In
// particular, a healthy YOLO heartbeat does not prove that a frame was analyzed.
export function cameraDiagnostic(device, detectorOnline, now) {
  if (!device?.camera) return {state: 'off', label: 'Камер унтраалттай', detail: ''};
  if (!device.frameAt || now - device.frameAt > 6500) return {
    state: 'no-frame', label: 'Кадр ирээгүй',
    detail: 'Утаснаас камерын кадр ирээгүй байна. Дэлгэцээ асаалттай байлгаж, камер дамжуулж байгааг шалгаарай.',
  };
  if (!detectorOnline) return {state: 'offline', label: 'Хүн таних сервер салсан', detail: 'Кадр ирж байна. Компьютер дээр хүн таних командыг ажиллуулаарай.'};
  if (!device.vision) return {
    state: 'waiting', label: 'Кадр ирсэн · танилт хүлээж байна',
    detail: 'Кадр серверт ирсэн. YOLO-оос боловсруулсан кадрын үр дүн хүлээж байна.',
  };
  if (!device.vision.fresh) return {
    state: 'stale', label: 'Танилтын үр дүн хоцорч байна',
    detail: 'Сүүлийн танилт хуучирсан. Компьютерийн Terminal дээрх хугацаа, сүлжээний алдааг шалгаарай.',
  };
  const count = device.vision.detected;
  if (!count) return {
    state: 'empty', label: 'Кадр шалгасан · 0 хүн',
    detail: 'Кадр боловсруулагдсан ч хүн олдоогүй. Бичлэгээ дэлгэц дүүрэн болгож, камертаа ойртуулж, бүтэн бие тод харагдуулаарай.',
  };
  if (!device.calibrated) return {
    state: 'uncalibrated', label: count + ' хүн танигдсан · талбай заагаагүй',
    detail: 'Хүн танигдсан. Стадионд байрлуулахын тулд 4 буланг заана. Нэг камераар туршихдаа “Кадрыг бүхэлд нь талбай гэж авах” дарж болно.',
  };
  if (!device.vision.inside) return {
    state: 'outside', label: count + ' хүн танигдсан · талбайн гадна',
    detail: 'Хүн танигдсан ч хөлийн байрлал сонгосон 4 булангийн гадна байна. Талбайн булангаа дахин тохируулаарай.',
  };
  return {
    state: 'mapped', label: count + ' хүн танигдсан · ' + device.vision.inside + ' нь талбайд',
    detail: 'Хүн танигдаж, талбайн байрлал шинэчлэгдэж байна.',
  };
}
