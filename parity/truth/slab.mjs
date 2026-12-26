const rotateLeft = (word, bits) => (word << bits) | (word >>> (32 - bits));

function mixedWord(word) {
  let mixed = Math.imul(word ^ (word >>> 16), 0x21f0aaad);
  mixed = Math.imul(mixed ^ (mixed >>> 15), 0x735a2d97);
  return mixed ^ (mixed >>> 15);
}

function uniformDoubles(seed, stream) {
  let absorbed = 0;
  for (const word of [seed >>> 0, Math.floor(seed / 2 ** 32) >>> 0, stream]) {
    absorbed = mixedWord((absorbed + 0x9e3779b9 + word) | 0);
  }
  let [a, b, c, d] = [1, 2, 3, 4].map((step) => mixedWord((absorbed + Math.imul(step, 0x9e3779b9)) | 0));
  const nextWord = () => {
    const word = Math.imul(rotateLeft(Math.imul(b, 5), 7), 9) >>> 0;
    const carried = b << 9;
    c ^= a;
    d ^= b;
    b ^= c;
    a ^= d;
    c ^= carried;
    d = rotateLeft(d, 11);
    return word;
  };
  return () => {
    const high = nextWord() >>> 5;
    const low = nextWord() >>> 6;
    return (high * 2 ** 26 + low) / 2 ** 53;
  };
}

function walkedShares(opticalThickness, paths, uniform) {
  let reflected = 0;
  let transmitted = 0;
  for (let path = 0; path < paths; path += 1) {
    let depth = 0;
    let cosine = 1;
    for (;;) {
      depth -= cosine * Math.log(1 - uniform());
      if (depth < 0) {
        reflected += 1;
        break;
      }
      if (depth > opticalThickness) {
        transmitted += 1;
        break;
      }
      cosine = 2 * uniform() - 1;
    }
  }
  return { reflected: reflected / paths, transmitted: transmitted / paths };
}

export function slabShares({ thickness, radius, paths, seed }) {
  const channels = radius.map((meanFreePath, channel) =>
    walkedShares(thickness / meanFreePath, paths, uniformDoubles(seed, channel)),
  );
  const standardError = (share) => Math.sqrt((share * (1 - share)) / paths);
  return {
    reflected: channels.map(({ reflected }) => reflected),
    transmitted: channels.map(({ transmitted }) => transmitted),
    reflected_error: channels.map(({ reflected }) => standardError(reflected)),
    transmitted_error: channels.map(({ transmitted }) => standardError(transmitted)),
  };
}
