const POINTS_PER_PANEL = 8;
const HORIZON = Math.PI / 2;
const NEAR_HORIZON = 1e-3;
const SHEEN_MASKING_JOIN = Math.PI / 3;
const AIR_IOR = 1;
const COAT_F0 = 0.04;
const SMALLEST_ALPHA = 1e-4;
const MEAN_SCHLICK_RISE = 1 / 21;
const SMOOTHEST_FLAKE = 0.002;
const CHANNELS = [0, 1, 2];

const mix = (from, to, share) => from + (to - from) * share;
const schlick = (f0, f90, cosine) => f0 + (f90 - f0) * (1 - cosine) ** 5;
const interfaceF0 = (iorBelow, iorAbove) => ((iorBelow - iorAbove) / (iorBelow + iorAbove)) ** 2;
const alphaOf = (roughness) => Math.max(roughness ** 2, SMALLEST_ALPHA);
const directionAt = (angle) => ({ angle, sin: Math.sin(angle), cos: Math.cos(angle) });

function gaussLegendre(count) {
  return Array.from({ length: count }, (_, i) => {
    let x = Math.cos((Math.PI * (i + 0.75)) / (count + 0.5));
    let slope = 1;
    for (let step = 0; step < 10; step += 1) {
      let [before, value] = [1, x];
      for (let degree = 2; degree <= count; degree += 1) {
        [before, value] = [value, ((2 * degree - 1) * x * value - (degree - 1) * before) / degree];
      }
      slope = (count * (x * value - before)) / (x * x - 1);
      x -= value / slope;
    }
    return { x, weight: 2 / ((1 - x * x) * slope * slope) };
  });
}
const GAUSS = gaussLegendre(POINTS_PER_PANEL);

function doublingEdges(centre, finest) {
  const edges = [centre];
  for (let reach = finest; reach < Math.PI; reach *= 2) edges.push(centre - reach, centre + reach);
  return edges;
}

function panelNodes(innerEdges, end) {
  const edges = [0, ...innerEdges.filter((edge) => edge > 0 && edge < end), end].sort((a, b) => a - b);
  return edges.slice(1).flatMap((edge, i) => {
    const half = (edge - edges[i]) / 2;
    return GAUSS.map(({ x, weight }) => ({ at: edges[i] + half * (1 + x), weight: half * weight }));
  });
}

function angleWhereItFlips(low, high, holds) {
  const holdsAtLow = holds(low);
  let [before, after] = [low, high];
  for (let halving = 0; halving < 40; halving += 1) {
    const middle = (before + after) / 2;
    if (holds(middle) === holdsAtLow) before = middle;
    else after = middle;
  }
  return before;
}

function turnNodes(edges) {
  return panelNodes(edges, Math.PI).map(({ at, weight }) => ({ sinHalfSquared: Math.sin(at / 2) ** 2, weight: 2 * weight }));
}

function lightRings(polarEdges, turnsOf) {
  const edges = [...polarEdges, SHEEN_MASKING_JOIN, ...doublingEdges(HORIZON, NEAR_HORIZON)];
  return panelNodes(edges, HORIZON).map(({ at, weight }) => {
    const light = directionAt(at);
    return { ...light, weight: weight * light.sin * light.cos, turnsFromMirror: turnsOf(light) };
  });
}

function halfVector(view, light, turnFromMirror) {
  const sideways = (light.sin - view.sin) ** 2 + 4 * light.sin * view.sin * turnFromMirror.sinHalfSquared;
  const lengthSquared = sideways + (light.cos + view.cos) ** 2;
  return { sinSquared: sideways / lengthSquared, viewCos: Math.sqrt(lengthSquared) / 2 };
}

function specularBrdf(alpha, view, light, half) {
  const squared = alpha * alpha;
  const distribution = squared / (Math.PI * (squared + (1 - squared) * half.sinSquared) ** 2);
  const viewTerm = light.cos * Math.sqrt(squared + (1 - squared) * view.cos ** 2);
  const lightTerm = view.cos * Math.sqrt(squared + (1 - squared) * light.cos ** 2);
  return distribution / (2 * (viewTerm + lightTerm));
}

const highlightTurnEdges = (alpha, view) => doublingEdges(0, Math.min(alpha / Math.tan(view.angle), 1));

function specularSplit(alpha, view, rings) {
  const split = { perF0: 0, perF90: 0 };
  for (const light of rings) {
    for (const turn of light.turnsFromMirror) {
      const half = halfVector(view, light, turn);
      const reflected = light.weight * turn.weight * specularBrdf(alpha, view, light, half);
      const grazing = schlick(0, 1, half.viewCos);
      split.perF0 += reflected * (1 - grazing);
      split.perF90 += reflected * grazing;
    }
  }
  return split;
}

function specularSplitToward(alpha, direction) {
  const turns = turnNodes(highlightTurnEdges(alpha, direction));
  return specularSplit(alpha, direction, lightRings(doublingEdges(direction.angle, alpha), () => turns));
}

function hemisphereMean(rings) {
  const mean = { perF0: 0, perF90: 0 };
  for (const { weight, split } of rings) {
    mean.perF0 += 2 * weight * split.perF0;
    mean.perF90 += 2 * weight * split.perF90;
  }
  return mean;
}

const lobeAlbedo = ({ f0, f90 }, { perF0, perF90 }) => f0.map((value) => value * perF0 + f90 * perF90);
const whiteAlbedo = ({ perF0, perF90 }) => perF0 + perF90;

function metalCompensation(f0, towardView, whiteTowardView, whiteMean) {
  const meanFresnel = mix(f0, 1, MEAN_SCHLICK_RISE);
  const scatteredAgain = (meanFresnel ** 2 * whiteMean) / (1 - meanFresnel * (1 - whiteMean));
  return 1 + (scatteredAgain * (1 - whiteTowardView)) / towardView;
}

function sheenMasking(alpha, cosine) {
  const share = (1 - alpha) ** 2;
  const a = mix(21.5473, 25.3245, share);
  const b = mix(3.82987, 3.32435, share);
  const c = mix(0.19823, 0.16801, share);
  const d = mix(-1.9776, -1.27393, share);
  const e = mix(-4.32054, -4.85967, share);
  const fit = (x) => a / (1 + b * x ** c) + d * x + e;
  return Math.exp(cosine < 0.5 ? fit(cosine) : 2 * fit(0.5) - fit(1 - cosine));
}

function sheenVisibility(alpha, view, light) {
  return 1 / ((1 + sheenMasking(alpha, view.cos) + sheenMasking(alpha, light.cos)) * 4 * view.cos * light.cos);
}

function sheenDistribution(alpha, half) {
  return ((2 + 1 / alpha) * half.sinSquared ** (0.5 / alpha)) / (2 * Math.PI);
}

function sheenAlbedo(alpha, view, rings) {
  let reflected = 0;
  for (const light of rings) {
    let ring = 0;
    for (const turn of light.turnsFromMirror) ring += turn.weight * sheenDistribution(alpha, halfVector(view, light, turn));
    reflected += light.weight * sheenVisibility(alpha, view, light) * ring;
  }
  return reflected;
}

function filmSensitivity(pathDifference, shifts) {
  const phase = 2 * Math.PI * pathDifference * 1e-9;
  const peak = (value, position, variance, shift) =>
    value * Math.sqrt(2 * Math.PI * variance) * Math.cos(position * phase + shift) * Math.exp(-(phase ** 2) * variance);
  const x = peak(5.4856e-13, 1.681e6, 4.3278e9, shifts[0]) + peak(9.747e-14, 2.2399e6, 4.5282e9, shifts[0]);
  const y = peak(4.4201e-13, 1.7953e6, 9.3046e9, shifts[1]);
  const z = peak(5.2481e-13, 2.2084e6, 6.6121e9, shifts[2]);
  return [
    (3.2404542 * x - 1.5371385 * y - 0.4985314 * z) / 1.0685e-7,
    (-0.969266 * x + 1.8760108 * y + 0.041556 * z) / 1.0685e-7,
    (0.0556434 * x - 0.2040259 * y + 1.0572252 * z) / 1.0685e-7,
  ];
}

function unclampedFilmFresnel(film, baseF0, cosOutside) {
  const sinInsideSquared = (AIR_IOR / film.ior) ** 2 * (1 - cosOutside ** 2);
  if (sinInsideSquared > 1) return [1, 1, 1];
  const cosInside = Math.sqrt(1 - sinInsideSquared);
  const pathDifference = 2 * film.ior * film.thickness * cosInside;
  const top = schlick(interfaceF0(film.ior, AIR_IOR), 1, cosOutside);
  const entering = 1 - top;
  const below = baseF0.map((f0) => {
    const root = Math.sqrt(f0 + 1e-4);
    const scaledBaseIor = 1 + root;
    const scaledFilmIor = film.ior * (1 - root);
    const bottom = schlick(interfaceF0(scaledBaseIor, scaledFilmIor), 1, cosInside);
    const roundTrip = Math.min(Math.max(top * bottom, 1e-5), 0.9999);
    return {
      roundTrip: Math.sqrt(roundTrip),
      returned: (entering ** 2 * bottom) / (1 - roundTrip),
      shift: (film.ior < AIR_IOR ? 0 : Math.PI) + (scaledBaseIor < scaledFilmIor ? Math.PI : 0),
    };
  });
  const waves = [1, 2].map((order) =>
    filmSensitivity(
      order * pathDifference,
      below.map(({ shift }) => order * shift),
    ),
  );
  return below.map(({ roundTrip, returned }, k) => {
    const interference = 2 * roundTrip * (waves[0][k] + roundTrip * waves[1][k]);
    return top + returned + (returned - entering) * interference;
  });
}

function viewToLightAnglesWhereFilmTurnsDark(film, baseF0) {
  const steps = 256;
  return CHANNELS.flatMap((k) => {
    const isLit = (halfAngle) => unclampedFilmFresnel(film, baseF0, Math.cos(halfAngle))[k] > 0;
    return Array.from({ length: steps }, (_, i) => [(HORIZON * i) / steps, (HORIZON * (i + 1)) / steps])
      .filter(([low, high]) => isLit(low) !== isLit(high))
      .map(([low, high]) => 2 * angleWhereItFlips(low, high, isLit));
  });
}

const filmFresnel = (film, baseF0, cosine) => unclampedFilmFresnel(film, baseF0, cosine).map((value) => Math.max(value, 0));

function readMaterial({
  base_color: baseColor = [0.8, 0.8, 0.8],
  metallic = 0,
  roughness = 0.5,
  specular_level: specularLevel = 0.5,
  specular_color: specularColor = [1, 1, 1],
  ior = 1.5,
  coat = 0,
  coat_roughness: coatRoughness = 0.03,
  sheen: { weight: sheenWeight = 0, color: sheenColor = 'base', roughness: sheenRoughness = 0.5 } = {},
  iridescence: { weight: filmWeight = 0, ior: filmIor = 1.3, thickness: filmThickness = 400 } = {},
  flakes: { weight: flakeWeight = 0, tilt = 15, color: flakeColor = 'base' } = {},
}) {
  const base = baseColor.slice(0, 3);
  const strength = 2 * specularLevel;
  const leastCosine = Math.cos((tilt * Math.PI) / 180);
  const meanSquaredTilt = 1 - (1 + leastCosine + leastCosine ** 2) / 3;
  const dielectricF0 = specularColor
    .slice(0, 3)
    .map((tint) => Math.min(strength * Math.min(interfaceF0(ior, AIR_IOR) * tint, 1), 1));
  return {
    alpha: alphaOf(roughness),
    lobes: [
      { share: 1 - metallic, isMetal: false, f0: dielectricF0, f90: Math.min(strength, 1), diffuse: base },
      { share: metallic, isMetal: true, f0: base, f90: 1, diffuse: [0, 0, 0] },
    ].filter(({ share }) => share > 0),
    film: { weight: filmWeight, ior: filmIor, thickness: filmThickness },
    coat: { weight: coat, alpha: alphaOf(coatRoughness) },
    sheen: {
      color: (sheenColor === 'base' ? base : sheenColor.slice(0, 3)).map((value) => sheenWeight * value),
      alpha: alphaOf(sheenRoughness),
    },
    flakes: {
      weight: flakeWeight,
      color: flakeColor === 'base' ? base : flakeColor.slice(0, 3),
      alpha: Math.min(Math.sqrt(Math.max(coatRoughness ** 2, SMOOTHEST_FLAKE) ** 2 + 2 * meanSquaredTilt), 1),
    },
  };
}

function metalOf(color, alpha, view) {
  const rings = lightRings(doublingEdges(view.angle, alpha), () => turnNodes(highlightTurnEdges(alpha, view)));
  const towardView = specularSplit(alpha, view, rings);
  const mean = hemisphereMean(rings.map((light) => ({ ...light, split: specularSplitToward(alpha, light) })));
  const restored = color.map((f0) => metalCompensation(f0, lobeAlbedo({ f0: [f0], f90: 1 }, towardView)[0], whiteAlbedo(towardView), whiteAlbedo(mean)));
  return lobeAlbedo({ f0: color, f90: 1 }, towardView).map((albedo, k) => albedo * restored[k]);
}

export function directionalAlbedo(params, viewDegrees) {
  const { alpha, lobes, film, coat, sheen, flakes } = readMaterial(params);
  const view = directionAt((viewDegrees * Math.PI) / 180);

  const strongestSheen = Math.max(...sheen.color);
  const sheenRings = strongestSheen > 0 ? lightRings([], () => turnNodes(doublingEdges(0, 0.05))) : [];
  const shareUnderSheen = (direction) =>
    Math.max(1 - strongestSheen * sheenAlbedo(sheen.alpha, direction, sheenRings), 0);
  const viewShareUnderSheen = shareUnderSheen(view);
  const isBaseLit = (lightAngle) => shareUnderSheen(directionAt(lightAngle)) > 0;
  const sheenHidesBaseFrom = angleWhereItFlips(SHEEN_MASKING_JOIN, HORIZON - NEAR_HORIZON, isBaseLit);

  const narrowest = coat.weight > 0 ? Math.min(alpha, coat.alpha) : alpha;
  const kinks = film.weight > 0 ? lobes.flatMap(({ f0 }) => viewToLightAnglesWhereFilmTurnsDark(film, f0)) : [];
  const rings = lightRings(
    [
      sheenHidesBaseFrom,
      ...doublingEdges(view.angle, narrowest),
      ...kinks.flatMap((kink) => [view.angle - kink, kink - view.angle, view.angle + kink]),
    ],
    (light) =>
      turnNodes([
        ...highlightTurnEdges(narrowest, view),
        ...kinks.map((kink) => Math.acos((light.cos * view.cos - Math.cos(kink)) / (light.sin * view.sin))),
      ]),
  ).map((light) => ({ ...light, split: specularSplitToward(alpha, light) }));

  const viewSplit = specularSplit(alpha, view, rings);
  const meanSplit = hemisphereMean(rings);
  const [whiteTowardView, whiteMean] = [viewSplit, meanSplit].map(whiteAlbedo);
  const compensated = lobes.map((lobe) => {
    const [towardView, mean] = [viewSplit, meanSplit].map((split) => lobeAlbedo(lobe, split));
    return {
      ...lobe,
      towardView,
      mean,
      bareCompensation: lobe.f0.map((f0, k) =>
        lobe.isMetal ? metalCompensation(f0, towardView[k], whiteTowardView, whiteMean) : 1,
      ),
      filmCompensation: filmFresnel(film, lobe.f0, 1).map((atNormal) => 1 + atNormal * (1 / whiteTowardView - 1)),
    };
  });

  const coatShare = coat.weight * schlick(COAT_F0, 1, view.cos);

  const flaked = flakes.weight > 0 ? metalOf(flakes.color, flakes.alpha, view) : [0, 0, 0];
  const albedo = flaked.map((sent) => (1 - coatShare) * flakes.weight * sent);
  for (const light of rings) {
    const baseShare = Math.min(viewShareUnderSheen, shareUnderSheen(light));
    const softVisibility = sheenVisibility(sheen.alpha, view, light);
    for (const turn of light.turnsFromMirror) {
      const half = halfVector(view, light, turn);
      const specular = specularBrdf(alpha, view, light, half);
      const soft = strongestSheen > 0 ? softVisibility * sheenDistribution(sheen.alpha, half) : 0;
      const clear = coatShare > 0 ? specularBrdf(coat.alpha, view, light, half) : 0;
      const base = [0, 0, 0];
      for (const lobe of compensated) {
        const towardLight = lobeAlbedo(lobe, light.split);
        const filmed = filmFresnel(film, lobe.f0, half.viewCos);
        for (const k of CHANNELS) {
          const bareSpecular = schlick(lobe.f0[k], lobe.f90, half.viewCos) * lobe.bareCompensation[k] * specular;
          const diffuse = lobe.diffuse[k] / Math.PI;
          const bareDiffuse = (diffuse * (1 - lobe.towardView[k]) * (1 - towardLight[k])) / (1 - lobe.mean[k]);
          const filmSpecular = filmed[k] * lobe.filmCompensation[k] * specular;
          const filmDiffuse = diffuse * (1 - Math.max(...filmed));
          base[k] += lobe.share * mix(bareSpecular + bareDiffuse, filmSpecular + filmDiffuse, film.weight);
        }
      }
      for (const k of CHANNELS) {
        const besideFlakes = (1 - flakes.weight) * (sheen.color[k] * soft + baseShare * base[k]);
        albedo[k] += light.weight * turn.weight * mix(besideFlakes, clear, coatShare);
      }
    }
  }
  return albedo;
}
