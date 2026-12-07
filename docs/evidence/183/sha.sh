for j in level-grid level-mesh plate-faces; do
  printf '%s ' $j; $NODE /nav/run-navigate.mjs < /x64/$j.stdin.json | $NODE -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const o=JSON.parse(s);console.log(require("crypto").createHash("sha256").update(Buffer.from(o.outputs.graph,"base64")).digest("hex"))})'
done
