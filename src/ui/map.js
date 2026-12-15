// North-up map of the world's airports and the terrain between them.
// East is +Y and draws to the right. North is +X and draws up.

export const MAP_CELLS = 96;

function collectPoints(airports, position) {
  const points = [];
  for (const airport of airports) {
    points.push(airport.position);
    for (const runway of airport.runways ?? []) {
      const heading = runway.heading * Math.PI / 180;
      points.push(runway.threshold);
      points.push({
        x: runway.threshold.x + Math.cos(heading) * runway.length,
        y: runway.threshold.y + Math.sin(heading) * runway.length,
      });
    }
  }
  if (position) points.push(position);
  return points;
}

function waterBeside(world, x, y) {
  if (!world?.height) return false;
  return world.height(x, y) < 1.5;
}

// Extra map space stays on land when one side of the airports is open water,
// so a shore is a strip instead of half the canvas.
function axisPads(span, side, lowWet, highWet) {
  const extra = Math.max(0, side - span);
  const minPad = Math.min(4500, extra / 2);
  const remain = extra - minPad * 2;
  if (remain <= 0) return [extra / 2, extra / 2];
  if (lowWet && !highWet) return [minPad, minPad + remain];
  if (highWet && !lowWet) return [minPad + remain, minPad];
  return [minPad + remain / 2, minPad + remain / 2];
}

export function mapBounds(airports, position, padding = 0.16, world = null) {
  const points = collectPoints(airports, position);
  if (world?.city) points.push({ x: world.city.x, y: world.city.y });
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const point of points) {
    minX = Math.min(minX, point.x);
    maxX = Math.max(maxX, point.x);
    minY = Math.min(minY, point.y);
    maxY = Math.max(maxY, point.y);
  }
  if (!Number.isFinite(minX)) {
    minX = -3000;
    maxX = 3000;
    minY = -3000;
    maxY = 3000;
  }
  const spanX = maxX - minX;
  const spanY = maxY - minY;
  const span = Math.max(spanX, spanY, 8000);
  const side = span * (1 + padding * 2);
  if (!world?.height) {
    const centerX = (minX + maxX) / 2;
    const centerY = (minY + maxY) / 2;
    const half = side / 2;
    return {
      minX: centerX - half,
      maxX: centerX + half,
      minY: centerY - half,
      maxY: centerY + half,
    };
  }
  const midX = (minX + maxX) / 2;
  const midY = (minY + maxY) / 2;
  const [southPad, northPad] = axisPads(
    spanX,
    side,
    waterBeside(world, minX - 4500, midY),
    waterBeside(world, maxX + 4500, midY),
  );
  const [westPad, eastPad] = axisPads(
    spanY,
    side,
    waterBeside(world, midX, minY - 4500),
    waterBeside(world, midX, maxY + 4500),
  );
  return {
    minX: minX - southPad,
    maxX: maxX + northPad,
    minY: minY - westPad,
    maxY: maxY + eastPad,
  };
}

export function project(bounds, north, east, size) {
  const width = bounds.maxY - bounds.minY;
  const height = bounds.maxX - bounds.minX;
  return {
    x: ((east - bounds.minY) / width) * size,
    y: ((bounds.maxX - north) / height) * size,
  };
}

export function boundsKey(world, bounds) {
  const span = bounds.maxX - bounds.minX;
  return [
    world?.seed ?? world?.id ?? 'world',
    Math.round(bounds.minX / 200),
    Math.round(bounds.minY / 200),
    Math.round(span / 200),
  ].join(':');
}

// Low ground stays green, high ground goes tan, so a mesa reads against the coast.
// Open water is its own blue, below the land ramp.
export function reliefColor(height, low, high) {
  if (height < 1.5) return [38, 112, 158];
  const span = Math.max(1, high - low);
  const t = Math.max(0, Math.min(1, (height - low) / span));
  const r = 0.22 + 0.46 * t;
  const g = 0.46 - 0.18 * t;
  const b = 0.24 + 0.02 * t;
  return [
    Math.round(r * 255),
    Math.round(g * 255),
    Math.round(b * 255),
  ];
}

export function terrainRaster(world, bounds, cells = MAP_CELLS) {
  const heights = new Float64Array(cells * cells);
  let low = Infinity;
  let high = -Infinity;
  const spanX = bounds.maxX - bounds.minX;
  const spanY = bounds.maxY - bounds.minY;
  for (let row = 0; row < cells; row += 1) {
    const north = bounds.maxX - ((row + 0.5) / cells) * spanX;
    for (let col = 0; col < cells; col += 1) {
      const east = bounds.minY + ((col + 0.5) / cells) * spanY;
      const height = world.height(north, east);
      heights[row * cells + col] = height;
      low = Math.min(low, height);
      high = Math.max(high, height);
    }
  }
  const pixels = new Uint8ClampedArray(cells * cells * 4);
  for (let i = 0; i < heights.length; i += 1) {
    const [r, g, b] = reliefColor(heights[i], low, high);
    const offset = i * 4;
    pixels[offset] = r;
    pixels[offset + 1] = g;
    pixels[offset + 2] = b;
    pixels[offset + 3] = 255;
  }
  return { heights, pixels, low, high, cells };
}

function overlaps(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

export function labelSpot(placed, width, x, y, size) {
  const candidates = [
    { x: x + 6, y: y - 4 },
    { x: x - width - 6, y: y - 4 },
    { x: x + 6, y: y + 14 },
    { x: x - width - 6, y: y + 14 },
  ];
  for (const spot of candidates) {
    const box = { x: spot.x, y: spot.y - 11, w: width + 2, h: 13 };
    if (box.x < 2 || box.y < 18 || box.x + box.w > size - 2 || box.y + box.h > size - 2) continue;
    if (placed.some((other) => overlaps(box, other))) continue;
    return { spot, box };
  }
  const spot = candidates[0];
  return { spot, box: { x: spot.x, y: spot.y - 11, w: width + 2, h: 13 } };
}

export function createMap() {
  let cache = null;

  function raster(world, bounds) {
    const key = boundsKey(world, bounds);
    if (cache?.key === key) return cache;
    const sample = terrainRaster(world, bounds, MAP_CELLS);
    const canvas = typeof OffscreenCanvas === 'function'
      ? new OffscreenCanvas(sample.cells, sample.cells)
      : document.createElement('canvas');
    canvas.width = sample.cells;
    canvas.height = sample.cells;
    const imageCtx = canvas.getContext('2d');
    imageCtx.putImageData(new ImageData(sample.pixels, sample.cells, sample.cells), 0, 0);
    cache = { key, canvas, low: sample.low, high: sample.high };
    return cache;
  }

  return {
    draw(ctx, world, position, heading, size, destinationId = null) {
      const bounds = mapBounds(world.airports ?? [], position, 0.16, world);
      const ground = raster(world, bounds);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(ground.canvas, 0, 0, size, size);

      ctx.save();
      ctx.strokeStyle = 'rgba(244, 247, 251, 0.85)';
      ctx.fillStyle = 'rgba(244, 247, 251, 0.92)';
      ctx.lineWidth = 2;
      ctx.font = '11px ui-sans-serif, system-ui, sans-serif';
      const labels = [];
      for (const airport of world.airports ?? []) {
        const here = destinationId && airport.id === destinationId;
        ctx.strokeStyle = here ? '#f2c14e' : 'rgba(244, 247, 251, 0.9)';
        ctx.fillStyle = here ? '#f2c14e' : '#f4f7fb';
        for (const runway of airport.runways ?? []) {
          const radians = runway.heading * Math.PI / 180;
          const end = {
            x: runway.threshold.x + Math.cos(radians) * runway.length,
            y: runway.threshold.y + Math.sin(radians) * runway.length,
          };
          const a = project(bounds, runway.threshold.x, runway.threshold.y, size);
          const b = project(bounds, end.x, end.y, size);
          let dx = b.x - a.x;
          let dy = b.y - a.y;
          const length = Math.hypot(dx, dy) || 1;
          if (length < 14) {
            dx *= 14 / length;
            dy *= 14 / length;
          }
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(a.x + dx, a.y + dy);
          ctx.stroke();
        }
        const mark = project(bounds, airport.position.x, airport.position.y, size);
        ctx.beginPath();
        ctx.arc(mark.x, mark.y, 3, 0, Math.PI * 2);
        ctx.fill();
        const width = ctx.measureText(airport.name).width;
        const placed = labelSpot(labels, width, mark.x, mark.y, size);
        labels.push(placed.box);
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(16, 24, 32, 0.8)';
        ctx.strokeText(airport.name, placed.spot.x, placed.spot.y);
        ctx.fillStyle = here ? '#f2c14e' : '#f4f7fb';
        ctx.fillText(airport.name, placed.spot.x, placed.spot.y);
      }

      if (world.city) {
        const mark = project(bounds, world.city.x, world.city.y, size);
        ctx.fillStyle = 'rgba(72, 58, 48, 0.95)';
        ctx.fillRect(mark.x - 5, mark.y - 4, 10, 8);
        ctx.strokeStyle = 'rgba(244, 247, 251, 0.7)';
        ctx.lineWidth = 1;
        ctx.strokeRect(mark.x - 5, mark.y - 4, 10, 8);
        const width = ctx.measureText(world.city.name).width;
        const placed = labelSpot(labels, width, mark.x, mark.y, size);
        labels.push(placed.box);
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(16, 24, 32, 0.8)';
        ctx.strokeText(world.city.name, placed.spot.x, placed.spot.y);
        ctx.fillStyle = '#f4f7fb';
        ctx.fillText(world.city.name, placed.spot.x, placed.spot.y);
      }

      const self = project(bounds, position.x, position.y, size);
      ctx.translate(self.x, self.y);
      ctx.rotate(heading);
      ctx.fillStyle = '#f2c14e';
      ctx.beginPath();
      ctx.moveTo(0, -9);
      ctx.lineTo(6, 7);
      ctx.lineTo(0, 3);
      ctx.lineTo(-6, 7);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      ctx.fillStyle = 'rgba(16, 24, 32, 0.72)';
      ctx.fillRect(8, 8, 18, 16);
      ctx.fillStyle = '#f4f7fb';
      ctx.font = '12px ui-sans-serif, system-ui, sans-serif';
      ctx.fillText('N', 12, 20);
    },
  };
}
