const COLORS = { lamps: '#edbf6c', works: '#9cceba', screens: '#e7a898' };

export function connectFloor(canvas, onSelect, onMove) {
  const context = canvas.getContext('2d');
  let view;
  let drag;

  function units(room) {
    const scale = Math.min((canvas.width - 106) / room.width, (canvas.height - 106) / room.height);
    return { scale, x: (canvas.width - scale * room.width) / 2, y: (canvas.height - scale * room.height) / 2 };
  }

  function screen(point) {
    return [view.units.x + point.x * view.units.scale, view.units.y + point.y * view.units.scale];
  }

  function pointer(event) {
    const rect = canvas.getBoundingClientRect();
    return [(event.clientX - rect.left) * canvas.width / rect.width, (event.clientY - rect.top) * canvas.height / rect.height];
  }

  function line(a, b) {
    context.beginPath();
    context.moveTo(...screen(a));
    context.lineTo(...screen(b));
    context.stroke();
  }

  function dot(point, radius, label) {
    const [x, y] = screen(point);
    context.beginPath();
    context.arc(x, y, radius, 0, 2 * Math.PI);
    context.fill();
    if (label) {
      context.strokeStyle = '#242e29';
      context.lineWidth = 4;
      context.strokeText(label, x + 13, y - 11);
      context.fillText(label, x + 13, y - 11);
    }
  }

  function render(plan, rows, selected) {
    view = { plan, rows, selected, units: units(plan.room) };
    const { width, height } = plan.room;
    const { x, y, scale } = view.units;
    const selectedRow = rows.find(row => row.id === selected && row.current);
    const work = plan.works.find(item => item.id === selected);
    const projected = (item, handle = null) => drag?.id === item.id && drag.handle === handle && drag.point
      ? drag.point : handle ? item[handle] : item;

    context.clearRect(0, 0, canvas.width, canvas.height);
    context.font = '14px system-ui';
    context.fillStyle = '#dbdbc8';
    context.fillText(width + ' × ' + height + ' m', x, y - 16);
    context.save();
    context.beginPath();
    context.rect(x, y, width * scale, height * scale);
    context.clip();
    context.fillStyle = '#2d3a32';
    context.fillRect(x, y, width * scale, height * scale);
    context.strokeStyle = '#3d4b41';
    context.lineWidth = 1;
    for (let u = 1; u < width; u++) line({ x: u, y: 0 }, { x: u, y: height });
    for (let v = 1; v < height; v++) line({ x: 0, y: v }, { x: width, y: v });

    for (const lamp of plan.lamps) {
      if (lamp.reach <= 0 || lamp.angle <= 0) continue;
      const [px, py] = screen(projected(lamp));
      const angle = lamp.aim * Math.PI / 180;
      const spread = lamp.angle * Math.PI / 360;
      context.beginPath();
      context.moveTo(px, py);
      context.arc(px, py, scale * lamp.reach, angle - spread, angle + spread);
      context.closePath();
      context.fillStyle = lamp.id === selected ? '#edbf6c32' : '#edbf6c17';
      context.fill();
    }
    if (work && selectedRow && !drag?.point) {
      for (const path of selectedRow.current.instant) {
        const lamp = plan.lamps.find(item => item.id === path.id);
        if (!lamp || !path.level) continue;
        context.setLineDash(path.screens.length ? [5, 5] : []);
        context.strokeStyle = path.lux > 0 ? '#f3cf88' : '#a7a7a7';
        context.lineWidth = 2;
        line(lamp, work);
      }
    }
    context.restore();
    context.strokeStyle = '#818c7f';
    context.lineWidth = 1;
    context.strokeRect(x, y, width * scale, height * scale);
    for (const sheet of plan.screens) {
      context.strokeStyle = COLORS.screens;
      context.lineWidth = sheet.id === selected ? 5 : 3;
      const a = projected(sheet, 'a');
      const b = projected(sheet, 'b');
      line(a, b);
      context.fillStyle = COLORS.screens;
      dot(a, 5, sheet.label);
      dot(b, 5);
    }
    for (const group of ['lamps', 'works']) {
      for (const item of plan[group]) {
        const row = rows.find(value => value.id === item.id);
        context.fillStyle = row?.reallocate ? '#f7a584' : COLORS[group];
        dot(projected(item), item.id === selected ? 9 : 6, item.label);
      }
    }
  }

  canvas.addEventListener('pointerdown', event => {
    if (!view || event.button !== 0 || drag) return;
    const [x, y] = pointer(event);
    let hit;
    let distance = 19;
    for (const group of ['screens', 'lamps', 'works']) {
      for (const item of view.plan[group]) {
        for (const handle of group === 'screens' ? ['a', 'b'] : [null]) {
          const [px, py] = screen(handle ? item[handle] : item);
          const candidate = Math.hypot(x - px, y - py);
          if (candidate < distance || (candidate === distance && item.id === view.selected)) {
            distance = candidate;
            hit = { id: item.id, group, handle, offset: [x - px, y - py], start: [x, y] };
          }
        }
      }
    }
    if (hit) {
      drag = { ...hit, pointerId: event.pointerId };
      canvas.setPointerCapture(event.pointerId);
      onSelect(hit.id);
    }
  });

  canvas.addEventListener('pointermove', event => {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const [x, y] = pointer(event);
    if (!drag.point && Math.hypot(x - drag.start[0], y - drag.start[1]) < 3) return;
    const bound = (pixel, start, max) => Math.min(max, Math.max(0, Math.round((pixel - start) * 100 / view.units.scale) / 100));
    drag.point = {
      x: bound(x - drag.offset[0], view.units.x, view.plan.room.width),
      y: bound(y - drag.offset[1], view.units.y, view.plan.room.height)
    };
    render(view.plan, view.rows, drag.id);
  });

  canvas.addEventListener('pointerup', event => {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const moved = drag;
    drag = null;
    if (moved.point) onMove(moved);
  });

  function cancel(event) {
    if (!drag || event.pointerId !== drag.pointerId) return;
    drag = null;
    render(view.plan, view.rows, view.selected);
  }
  canvas.addEventListener('pointercancel', cancel);
  canvas.addEventListener('lostpointercapture', cancel);
  return render;
}
