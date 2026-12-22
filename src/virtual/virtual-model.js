// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright © 2026 Morten Øien Eriksen

import * as THREE from 'three';

// The keyboard case and 1541 both include their rubber feet. A trailing
// cable dips slightly below the case, so use the case alone as the datum.
export function levelDrive(root) {
  const drive = root.getObjectByName('1541_3');
  if (!drive) return;
  let body;
  root.traverse((node) => {
    if (node.material?.name === 'computer_main_body') body = node;
  });
  if (!body) return;
  root.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(drive);
  const floor = new THREE.Box3().setFromObject(body).min.y;
  const gap = bounds.min.y - floor;
  if (!Number.isFinite(gap) || gap <= 1e-6) return;
  const point = drive.getWorldPosition(new THREE.Vector3());
  point.y -= gap;
  drive.position.copy(drive.parent.worldToLocal(point));
  drive.updateMatrixWorld(true);

  // Both GLBs combine all plugs in one mesh and all cables in another.
  // Move the plug just behind the drive rigidly. Ease out the displacement
  // down its hanging lead, leaving the loops on the desk untouched.
  root.traverse((node) => {
    const name = node.material?.name;
    if (name !== 'connector' && name !== 'cable') return;
    const geo = node.geometry;
    const pos = geo.attributes.position;
    const inverse = node.matrixWorld.clone().invert();
    for (let i = 0; i < pos.count; i++) {
      point.fromBufferAttribute(pos, i).applyMatrix4(node.matrixWorld);
      if (
        point.x < bounds.min.x ||
        point.x > bounds.max.x ||
        point.z > bounds.min.z + 0.25 ||
        point.z < bounds.min.z - 1 ||
        point.y <= floor + 0.24
      )
        continue;
      point.y -= gap * THREE.MathUtils.smoothstep(point.y - floor, 0.24, 0.68);
      point.applyMatrix4(inverse);
      pos.setXYZ(i, point.x, point.y, point.z);
    }
    pos.needsUpdate = true;
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
  });
}
