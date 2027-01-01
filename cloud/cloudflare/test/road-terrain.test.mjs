import test from "node:test";
import assert from "node:assert/strict";
import { cover, SCENES } from "../ui/src/ufuk/lib/scenes.js";
import { COLORS, heightAt, lightTrail, project, trailBand, trailMarks } from "../ui/src/ufuk/lib/trail.js";

test("the calendar follows the ridge through the mist and across the rock", () => {
  assert.equal(heightAt(.06), .8);
  assert.equal(heightAt(.302), .727);
  assert.equal(heightAt(.798), .644);
  for (let i = 1; i <= 1000; i++) {
    assert.ok(Math.abs(heightAt(i/1000) - heightAt((i-1)/1000)) < .002);
  }
});

test("all 14 positions and intermediate swipes stay in the same cropped layer as the date anchors", () => {
  for (const [w,h] of [[320,748],[390,844],[430,932],[844,920],[1440,800],[1440,900],[2560,1400]]) {
    const land = cover(w,h,SCENES["bugun@oglen"]);
    const band = trailBand(w,h,land);
    assert.ok(band.height < h * .6);
    for (let cam = 0; cam <= 13; cam += .5) {
      const points = trailMarks(cam,w,h,land);
      assert.ok(points.length > 5);
      for (const p of points) {
        assert.ok(p.y > band.top + 4 && p.y < band.top + band.height - 4);
        assert.ok(p.alpha > 0 && p.alpha <= 1);
        assert.ok(Math.abs(p.y - project(p.z,w,h,land).y) < .001);
        const day = Math.round(cam + p.z);
        if (day >= 0 && day <= 13 && p.z <= 3) {
          assert.ok(Math.abs(p.x - project(day - cam,w,h,land).x) > 9);
        }
      }
    }
  }
});

test("the same path catches light in all five scenes and does not paint ahead of the opening", () => {
  for (const [time,color] of Object.entries(COLORS)) {
    const scene = SCENES["bugun@" + time];
    const points = trailMarks(0,390,844,cover(390,844,scene));
    const angles = [];
    const context = {
      beginPath(){}, fill(){},
      ellipse(x,y,w,h,angle){
        assert.ok(w > h && h > 0 && Number.isFinite(x+y+angle));
        angles.push(angle);
      }
    };
    lightTrail(context,points,0,1,color,scene.tone==="acik");
    assert.ok(angles.length > 0 && angles.some(a=>a<0));
    assert.ok(angles.length < points.length * 2);
    assert.equal(context.globalAlpha,1);
  }
});
