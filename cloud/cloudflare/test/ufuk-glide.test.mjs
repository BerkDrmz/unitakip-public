import test from "node:test";
import assert from "node:assert/strict";
import { glide, lasting } from "../ui/src/ufuk/lib/glide.js";

test("the drop reaches the tapped tab without ever passing it or turning back", () => {
  for (const [from, to] of [[0, 4], [4, 0], [1, 2], [2.37, 0]]) {
    const path = glide(from, to), way = Math.sign(to - from);
    assert.deepEqual(path[0], [from, 0, 0]);
    assert.deepEqual(path.at(-1), [to, 0, 1]);
    for (let i = 1; i < path.length; i++) {
      assert.ok((path[i][0] - path[i - 1][0]) * way >= 0);
      assert.ok(path[i][1] >= 0 && path[i][1] <= 1);
    }
    assert.ok(lasting(path) > 250 && lasting(path) < 700);
  }
});
test("a longer trip stretches the drop more, and it settles back to its own shape", () => {
  const peak = path => Math.max(...path.map(f => f[1]));
  assert.ok(peak(glide(0, 4)) > peak(glide(0, 1)));
  assert.ok(glide(0, 4).at(-2)[1] < 0.03);
});
test("no trip, no animation", () => assert.equal(glide(2, 2).length, 1));
