// 宣告全域變數儲存 Three.js 的核心場景物件
let scene, renderer, camera;
// 儲存所有 NPC 移動或飛行的角色陣列
let travelers = [];
// 儲存所有靜態建築與道具的圓柱/矩形碰撞體陣列（防止玩家穿越物件）
let staticColliders = [];
// 儲存油屋通關發光光環參考與油屋中心座標
let bathhouseBeacon = null;
const BATHHOUSE_POS = { x: 11.2, z: 5.2 };

// 儲存煙火與彩帶慶祝粒子陣列
let celebrationParticles = [];
let isCelebrationActive = false;

// 儲存玩家自訂角色群組與狀態資訊
let playerMesh = null;
let playerState = {
  x: 0,           // 玩家目前 X 座標
  y: 0.5,         // 玩家目前 Y 座標
  z: -8.5,        // 玩家目前 Z 座標（出生在鳥居前方廣場）
  radius: 0.36,   // 玩家角色實體碰撞半徑
  speed: 0.14,    // 玩家移動速度
  isMoving: false // 玩家目前是否正在移動
};

// 初始化 Three.js 場景、燈光與所有 3D 物件的函式
function initThreeScene() {
  // 建立 Three.js 場景物件
  scene = new THREE.Scene();
  // 設定神隱少女風格的淡藍色天空霧氣，營造柔和遠景層次
  scene.fog = new THREE.FogExp2(0xd8f1ff, 0.01);

  // 建立透視攝影機 (初始視角 45 度，長寬比為視窗比例，近裁面 0.1，遠裁面 1000)
  camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 1000);

  // 建立 WebGL 渲染器並開啟抗鋸齒，讓多邊形邊緣更平滑
  renderer = new THREE.WebGLRenderer({ antialias: true });
  // 設定渲染器畫布尺寸為整個瀏覽器視窗大小
  renderer.setSize(window.innerWidth, window.innerHeight);
  // 設定背景顏色為清澈的淡藍色
  renderer.setClearColor(0xd8f1ff);
  // 開啟渲染器的陰影貼圖功能
  renderer.shadowMap.enabled = true;
  // 設定陰影類型為 PCFSoftShadowMap，產生柔和的陰影邊緣
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  // 將 Three.js 的畫布加入到網頁的 body 中
  document.body.appendChild(renderer.domElement);

  // 清空靜態碰撞體清單
  staticColliders = [];

  // 設定場景燈光系統
  setupLights();
  // 建立淡藍色水面
  createWater();
  // 建立 3 座帶有黃黑斜條紋與泥土岩石地層厚度的方形浮島平台
  createIslands();
  // 建立連接平台之間的紅色欄杆木橋
  createBridges();
  // 建立神隱少女風格的紅色鳥居（並註冊兩側柱子碰撞體）
  createTorii(0, 0.5, -14);
  // 在右前方平台建立參考圖片造型的油屋建築（並註冊油屋與煙囪碰撞體）
  createBathhouse(BATHHOUSE_POS.x, 0.5, BATHHOUSE_POS.z);
  // 建立長椅、復古路燈、楓葉樹與櫻花樹（並註冊各自碰撞體）
  populatePropsAndTrees();
  // 建立過橋飛行的小角精靈、穿梭三島的無臉男、小貓、小狗與一般路人
  createTravelers();
}

// 註冊靜態圓形碰撞體的工具函式（x, z 為世界座標，r 為實體半徑，label 為物件名稱）
function addStaticCircleCollider(x, z, r, label, chatText) {
  staticColliders.push({ type: 'circle', x, z, r, label, chatText });
}

// 註冊靜態旋轉矩形碰撞體的工具函式（用於長椅與油屋主樓）
function addStaticBoxCollider(x, z, halfW, halfD, rotY, label, chatText) {
  staticColliders.push({ type: 'box', x, z, halfW, halfD, rotY, label, chatText });
}

// 檢查玩家圓形半徑是否與任何靜態建築、樹木、長椅、路燈或鳥居發生碰撞
function checkStaticCollision(nx, nz, playerR) {
  for (let i = 0; i < staticColliders.length; i++) {
    const col = staticColliders[i];
    if (col.type === 'circle') {
      const dist = Math.hypot(nx - col.x, nz - col.z);
      if (dist < playerR + col.r) {
        return true; // 發生圓形碰撞
      }
    } else if (col.type === 'box') {
      // 將玩家座標轉換到矩形局部座標系以支援旋轉角度
      const dx = nx - col.x;
      const dz = nz - col.z;
      const cosA = Math.cos(-col.rotY);
      const sinA = Math.sin(-col.rotY);
      const localX = dx * cosA - dz * sinA;
      const localZ = dx * sinA + dz * cosA;
      // 找出矩形上距離玩家最近的點
      const clampedX = Math.max(-col.halfW, Math.min(col.halfW, localX));
      const clampedZ = Math.max(-col.halfD, Math.min(col.halfD, localZ));
      const distSq = (localX - clampedX) ** 2 + (localZ - clampedZ) ** 2;
      if (distSq < playerR * playerR) {
        return true; // 發生矩形碰撞
      }
    }
  }
  return false;
}

// 檢查玩家是否與任何 NPC 人物或動物發生實體碰撞（防止穿越其他角色）
function checkNpcCollision(nx, nz, playerR) {
  for (let i = 0; i < travelers.length; i++) {
    const t = travelers[i];
    const npcPos = t.mesh.position;
    const dist = Math.hypot(nx - npcPos.x, nz - npcPos.z);
    if (dist < playerR + t.radius) {
      return t; // 回傳碰觸到的 NPC 物件
    }
  }
  return null;
}

// 動態繪製玩家頭頂「暱稱懸浮標籤 (Sprite)」的函式
function createNicknameSprite(nickname) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = 'rgba(25, 45, 65, 0.78)';
  ctx.beginPath();
  ctx.roundRect(16, 10, 224, 44, 22);
  ctx.fill();

  ctx.strokeStyle = '#ffea9f';
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 26px "Microsoft JhengHei", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(nickname || '浮島旅人', 128, 33);

  const texture = new THREE.CanvasTexture(canvas);
  const spriteMat = new THREE.SpriteMaterial({ map: texture, transparent: true });
  const sprite = new THREE.Sprite(spriteMat);
  sprite.scale.set(2.0, 0.5, 1);
  sprite.position.set(0, 1.85, 0);
  return sprite;
}

// 動態繪製角色「表情臉部貼圖」的函式
function createFaceTexture(expression) {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#ffe2c6';
  ctx.fillRect(0, 0, 128, 128);

  ctx.fillStyle = 'rgba(255, 130, 150, 0.45)';
  ctx.beginPath();
  ctx.arc(38, 74, 10, 0, Math.PI * 2);
  ctx.arc(90, 74, 10, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#2b211c';
  ctx.fillStyle = '#2b211c';
  ctx.lineWidth = 4.5;
  ctx.lineCap = 'round';

  if (expression === 'happy') {
    ctx.beginPath();
    ctx.arc(44, 62, 9, Math.PI, 0);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(84, 62, 9, Math.PI, 0);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(64, 78, 10, 0, Math.PI);
    ctx.fill();
  } else if (expression === 'cute') {
    ctx.beginPath();
    ctx.arc(45, 60, 6.5, 0, Math.PI * 2);
    ctx.arc(83, 60, 6.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(64, 80, 6, 0, Math.PI);
    ctx.stroke();
  } else if (expression === 'cool') {
    ctx.beginPath();
    ctx.moveTo(35, 50); ctx.lineTo(53, 55);
    ctx.moveTo(93, 50); ctx.lineTo(75, 55);
    ctx.stroke();
    ctx.fillRect(41, 58, 9, 6);
    ctx.fillRect(78, 58, 9, 6);
    ctx.beginPath();
    ctx.moveTo(54, 82); ctx.lineTo(75, 78);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.arc(45, 60, 5.5, 0, Math.PI * 2);
    ctx.arc(83, 60, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(64, 76, 9, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();
  }

  return new THREE.CanvasTexture(canvas);
}

// 依據玩家在創建視窗選擇的造型，建立 3D 玩家角色的函式
function createCustomPlayer(options) {
  if (playerMesh) {
    scene.remove(playerMesh);
  }

  const group = new THREE.Group();
  const hairMat = new THREE.MeshStandardMaterial({ color: options.hairColor, roughness: 0.65 });
  const outfitMat = new THREE.MeshStandardMaterial({ color: options.outfitColor, roughness: 0.6 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xffe2c6, roughness: 0.5 });

  if (options.outfitStyle === 'sailor') {
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.21, 0.45, 12), whiteMat);
    torso.position.y = 0.62;
    torso.castShadow = true;
    group.add(torso);

    const collar = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.08, 0.34), outfitMat);
    collar.position.set(0, 0.8, -0.02);
    group.add(collar);

    const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.32, 0.34, 12), outfitMat);
    skirt.position.y = 0.28;
    skirt.castShadow = true;
    group.add(skirt);
  } else if (options.outfitStyle === 'cloak') {
    const cloak = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.36, 0.82, 12), outfitMat);
    cloak.position.y = 0.46;
    cloak.castShadow = true;
    group.add(cloak);

    const shoulder = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.32, 0.24, 12), whiteMat);
    shoulder.position.y = 0.76;
    group.add(shoulder);
  } else {
    const tunic = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.27, 0.78, 12), outfitMat);
    tunic.position.y = 0.45;
    tunic.castShadow = true;
    group.add(tunic);

    const sash = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.24, 0.12, 12), whiteMat);
    sash.position.y = 0.5;
    group.add(sash);
  }

  [-0.25, 0.25].forEach((ax) => {
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.42, 8), skinMat);
    arm.position.set(ax, 0.58, 0);
    arm.rotation.z = ax < 0 ? 0.22 : -0.22;
    group.add(arm);
  });

  const faceTex = createFaceTexture(options.expression);
  const headMat = new THREE.MeshStandardMaterial({ map: faceTex, roughness: 0.5 });
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.26, 16, 16), headMat);
  head.position.y = 1.06;
  head.rotation.y = -Math.PI / 2;
  head.castShadow = true;
  group.add(head);

  const hairCap = new THREE.Mesh(
    new THREE.SphereGeometry(0.275, 16, 16, 0, Math.PI * 2, 0, Math.PI * 0.58),
    hairMat
  );
  hairCap.position.y = 1.08;
  hairCap.rotation.x = -0.25;
  hairCap.castShadow = true;
  group.add(hairCap);

  if (options.hairStyle === 'bun') {
    const bun = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 12), hairMat);
    bun.position.set(0, 1.38, -0.04);
    bun.castShadow = true;
    group.add(bun);
  } else if (options.hairStyle === 'twintails') {
    [-0.28, 0.28].forEach((tx) => {
      const tail = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.45, 10), hairMat);
      tail.position.set(tx, 0.96, -0.05);
      tail.rotation.z = tx < 0 ? -0.25 : 0.25;
      tail.castShadow = true;
      group.add(tail);
    });
  } else if (options.hairStyle === 'horns') {
    const hornMat = new THREE.MeshStandardMaterial({ color: 0xfff3d1, roughness: 0.4 });
    [-0.12, 0.12].forEach((hx) => {
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.22, 8), hornMat);
      horn.position.set(hx, 1.35, 0.04);
      horn.rotation.z = hx < 0 ? 0.25 : -0.25;
      group.add(horn);
    });
  }

  const nameSprite = createNicknameSprite(options.nickname);
  group.add(nameSprite);

  group.traverse((child) => {
    child.frustumCulled = false;
  });

  // 設定玩家出生位置於鳥居前方安全空地
  playerState.x = 0;
  playerState.y = 0.5;
  playerState.z = -8.5;
  group.position.set(playerState.x, playerState.y, playerState.z);
  scene.add(group);
  playerMesh = group;
}

// 判斷座標 (nx, nz) 是否位於「三座島嶼平台」或「三座紅橋」可行走區域的函式
function getWalkableSurface(nx, nz) {
  // 1. 後方主島 (中心 0, -12，半寬 5.4)
  if (Math.abs(nx - 0) <= 5.4 && Math.abs(nz - (-12)) <= 5.4) {
    return { walkable: true, y: 0.5 };
  }
  // 2. 左前方小島 (中心 -11, 6，半寬 4.9)
  if (Math.abs(nx - (-11)) <= 4.9 && Math.abs(nz - 6) <= 4.9) {
    return { walkable: true, y: 0.5 };
  }
  // 3. 右前方油屋島 (中心 11, 6，半寬 5.4)
  if (Math.abs(nx - 11) <= 5.4 && Math.abs(nz - 6) <= 5.4) {
    return { walkable: true, y: 0.5 };
  }
  // 4. 前方中央紅橋上 (X: -6.2 ~ 5.8, Z: 6 ± 0.9)
  if (nx >= -6.2 && nx <= 5.8 && Math.abs(nz - 6) <= 0.9) {
    return { walkable: true, y: 0.62 };
  }
  // 5. 左紅橋線段上 (-4, -6) 到 (-8, 1)
  if (isPointNearSegment(nx, nz, -4, -6, -8, 1, 0.95)) {
    return { walkable: true, y: 0.62 };
  }
  // 6. 右紅橋線段上 (4, -6) 到 (8, 1)
  if (isPointNearSegment(nx, nz, 4, -6, 8, 1, 0.95)) {
    return { walkable: true, y: 0.62 };
  }
  return { walkable: false, y: 0.5 };
}

// 計算平面點 (px, pz) 到線段 (ax, az)-(bx, bz) 距離是否小於橋寬 halfWidth 的工具函式
function isPointNearSegment(px, pz, ax, az, bx, bz, halfWidth) {
  const vx = bx - ax;
  const vz = bz - az;
  const wx = px - ax;
  const wz = pz - az;
  const lenSq = vx * vx + vz * vz;
  const t = Math.max(-0.15, Math.min(1.15, (wx * vx + wz * vz) / lenSq));
  const projX = ax + t * vx;
  const projZ = az + t * vz;
  const distSq = (px - projX) * (px - projX) + (pz - projZ) * (pz - projZ);
  return distSq <= halfWidth * halfWidth;
}

// 每一幀更新玩家角色移動與實體碰撞檢測的函式
function updatePlayer(timeSec, moveDirX, moveDirZ) {
  if (!playerMesh) return;

  const inputLen = Math.hypot(moveDirX, moveDirZ);
  if (inputLen > 0.01) {
    playerState.isMoving = true;
    const stepX = (moveDirX / inputLen) * playerState.speed;
    const stepZ = (moveDirZ / inputLen) * playerState.speed;

    // 測試 X 軸移動：必須在可行走地面、不撞到靜態建築道具、且不穿越任何 NPC 角色
    const nextX = playerState.x + stepX;
    const surfX = getWalkableSurface(nextX, playerState.z);
    if (
      surfX.walkable &&
      !checkStaticCollision(nextX, playerState.z, playerState.radius) &&
      !checkNpcCollision(nextX, playerState.z, playerState.radius)
    ) {
      playerState.x = nextX;
      playerState.y = surfX.y;
    }

    // 測試 Z 軸移動：必須在可行走地面、不撞到靜態建築道具、且不穿越任何 NPC 角色
    const nextZ = playerState.z + stepZ;
    const surfZ = getWalkableSurface(playerState.x, nextZ);
    if (
      surfZ.walkable &&
      !checkStaticCollision(playerState.x, nextZ, playerState.radius) &&
      !checkNpcCollision(playerState.x, nextZ, playerState.radius)
    ) {
      playerState.z = nextZ;
      playerState.y = surfZ.y;
    }

    // 讓玩家角色平滑轉向移動方向
    playerMesh.rotation.y = Math.atan2(stepX, stepZ);

    // 走路時的輕快上下彈跳律動
    const bounce = Math.abs(Math.sin(timeSec * 12.0)) * 0.1;
    playerMesh.position.set(playerState.x, playerState.y + bounce, playerState.z);
    playerMesh.rotation.z = Math.sin(timeSec * 12.0) * 0.06;
  } else {
    playerState.isMoving = false;
    playerMesh.position.set(playerState.x, playerState.y, playerState.z);
    playerMesh.rotation.z = 0;
  }
}

// 啟動油屋通關後的煙火與彩色飄帶慶祝特效
function triggerCelebrationEffects() {
  isCelebrationActive = true;
  // 在油屋上方連續施放 5 發不同顏色的立體煙火
  const fireworkColors = [0xff4d6d, 0xffd166, 0x06d6a0, 0x4cc9f0, 0xc77dff];
  fireworkColors.forEach((col, idx) => {
    setTimeout(() => {
      spawnFireworkBurst(
        BATHHOUSE_POS.x + (Math.random() - 0.5) * 6,
        7.5 + Math.random() * 3.5,
        BATHHOUSE_POS.z + (Math.random() - 0.5) * 6,
        col
      );
    }, idx * 450);
  });

  // 同時灑下 90 片五彩繽紛的飄落彩帶方片
  const ribbonColors = [0xff595e, 0xffca3a, 0x8ac926, 0x1982c4, 0x6a4c93, 0xff99c8];
  for (let i = 0; i < 90; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: ribbonColors[i % ribbonColors.length],
      side: THREE.DoubleSide
    });
    const ribbon = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.12), mat);
    ribbon.position.set(
      BATHHOUSE_POS.x + (Math.random() - 0.5) * 14,
      8 + Math.random() * 7,
      BATHHOUSE_POS.z + (Math.random() - 0.5) * 14
    );
    scene.add(ribbon);
    celebrationParticles.push({
      mesh: ribbon,
      type: 'ribbon',
      vx: (Math.random() - 0.5) * 0.04,
      vy: -0.04 - Math.random() * 0.04,
      vz: (Math.random() - 0.5) * 0.04,
      rotSpeed: (Math.random() - 0.5) * 0.15,
      life: 360
    });
  }
}

// 在指定座標產生一團煙火爆炸粒子的函式
function spawnFireworkBurst(cx, cy, cz, colorHex) {
  const mat = new THREE.MeshBasicMaterial({ color: colorHex });
  const geo = new THREE.SphereGeometry(0.11, 6, 6);
  for (let i = 0; i < 42; i++) {
    const spark = new THREE.Mesh(geo, mat);
    spark.position.set(cx, cy, cz);
    scene.add(spark);
    // 均勻球面散射速度向量
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(2 * Math.random() - 1);
    const speed = 0.08 + Math.random() * 0.12;
    celebrationParticles.push({
      mesh: spark,
      type: 'firework',
      vx: Math.sin(phi) * Math.cos(theta) * speed,
      vy: Math.cos(phi) * speed + 0.04,
      vz: Math.sin(phi) * Math.sin(theta) * speed,
      life: 95
    });
  }
}

// 每一幀更新煙火與彩帶粒子的位置與生命週期
function updateCelebrationParticles() {
  for (let i = celebrationParticles.length - 1; i >= 0; i--) {
    const p = celebrationParticles[i];
    p.mesh.position.x += p.vx;
    p.mesh.position.y += p.vy;
    p.mesh.position.z += p.vz;

    if (p.type === 'firework') {
      p.vy -= 0.0025; // 重力下墜感
      p.mesh.scale.multiplyScalar(0.975);
    } else {
      // 彩帶左右飄擺旋轉
      p.mesh.rotation.x += p.rotSpeed;
      p.mesh.rotation.y += p.rotSpeed;
      p.vx += Math.sin(p.life * 0.1) * 0.002;
    }

    p.life--;
    if (p.life <= 0 || p.mesh.position.y < 0.1) {
      scene.remove(p.mesh);
      celebrationParticles.splice(i, 1);
    }
  }
}

// 設定柔和環境光與太陽平行光的函式
function setupLights() {
  const hemiLight = new THREE.HemisphereLight(0xffffff, 0xbfe6ff, 0.78);
  hemiLight.position.set(0, 50, 0);
  scene.add(hemiLight);

  const dirLight = new THREE.DirectionalLight(0xfff3d6, 0.85);
  dirLight.position.set(25, 42, 22);
  dirLight.castShadow = true;
  dirLight.shadow.mapSize.width = 2048;
  dirLight.shadow.mapSize.height = 2048;
  const d = 38;
  dirLight.shadow.camera.left = -d;
  dirLight.shadow.camera.right = d;
  dirLight.shadow.camera.top = d;
  dirLight.shadow.camera.bottom = -d;
  dirLight.shadow.bias = -0.0005;
  scene.add(dirLight);
}

// 建立神隱少女風格淡藍色水面的函式
function createWater() {
  const waterGeo = new THREE.PlaneGeometry(350, 350);
  const waterMat = new THREE.MeshStandardMaterial({
    color: 0x89d4f5,
    roughness: 0.25,
    metalness: 0.1,
    transparent: true,
    opacity: 0.88
  });
  const water = new THREE.Mesh(waterGeo, waterMat);
  water.rotation.x = -Math.PI / 2;
  water.position.y = 0;
  water.receiveShadow = true;
  scene.add(water);
}

// 動態繪製黃黑斜條紋 Canvas 貼圖的函式
function createHazardStripeTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#f5c731';
  ctx.fillRect(0, 0, 128, 128);

  ctx.fillStyle = '#262626';
  for (let i = -128; i < 256; i += 32) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 16, 0);
    ctx.lineTo(i - 48, 128);
    ctx.lineTo(i - 64, 128);
    ctx.closePath();
    ctx.fill();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(6, 1);
  return texture;
}

// 建立 3 塊方形平台小島的函式
function createIslands() {
  const stripeTex = createHazardStripeTexture();
  const soilMat = new THREE.MeshStandardMaterial({ color: 0x7a5638, roughness: 0.92 });
  const rockMat = new THREE.MeshStandardMaterial({
    color: 0x5c5852,
    roughness: 0.95,
    flatShading: true
  });

  const islandConfigs = [
    { x: 0, z: -12, w: 12, d: 12 },
    { x: -11, z: 6, w: 11, d: 11 },
    { x: 11, z: 6, w: 12, d: 12 }
  ];

  islandConfigs.forEach((cfg) => {
    const islandGroup = new THREE.Group();

    const topMesh = new THREE.Mesh(
      new THREE.BoxGeometry(cfg.w, 0.5, cfg.d),
      new THREE.MeshStandardMaterial({ color: 0x8ec973, roughness: 0.85 })
    );
    topMesh.position.set(0, 0.25, 0);
    topMesh.castShadow = true;
    topMesh.receiveShadow = true;
    islandGroup.add(topMesh);

    const stripeMesh = new THREE.Mesh(
      new THREE.BoxGeometry(cfg.w - 0.16, 0.45, cfg.d - 0.16),
      new THREE.MeshStandardMaterial({ map: stripeTex, roughness: 0.6 })
    );
    stripeMesh.position.set(0, -0.22, 0);
    stripeMesh.castShadow = true;
    stripeMesh.receiveShadow = true;
    islandGroup.add(stripeMesh);

    const soilMesh = new THREE.Mesh(
      new THREE.BoxGeometry(cfg.w - 0.55, 0.55, cfg.d - 0.55),
      soilMat
    );
    soilMesh.position.set(0, -0.72, 0);
    soilMesh.castShadow = true;
    soilMesh.receiveShadow = true;
    islandGroup.add(soilMesh);

    const rockMesh = new THREE.Mesh(
      new THREE.BoxGeometry(cfg.w - 1.2, 0.75, cfg.d - 1.2),
      rockMat
    );
    rockMesh.position.set(0, -1.35, 0);
    rockMesh.receiveShadow = true;
    islandGroup.add(rockMesh);

    const rockOutcropGeo = new THREE.DodecahedronGeometry(0.65, 0);
    [
      [-cfg.w * 0.35, -0.95, cfg.d * 0.42],
      [cfg.w * 0.32, -1.0, cfg.d * 0.43],
      [cfg.w * 0.43, -0.95, -cfg.d * 0.25],
      [-cfg.w * 0.43, -1.0, -cfg.d * 0.3]
    ].forEach(([rx, ry, rz]) => {
      const outcrop = new THREE.Mesh(rockOutcropGeo, rockMat);
      outcrop.position.set(rx, ry, rz);
      outcrop.scale.set(1.2, 0.8, 1.1);
      islandGroup.add(outcrop);
    });

    islandGroup.position.set(cfg.x, 0, cfg.z);
    scene.add(islandGroup);
  });
}

// 建立連接平台之間的紅色欄杆橋樑函式
function createBridges() {
  const bridgePairs = [
    { start: new THREE.Vector3(-4, 0.5, -6), end: new THREE.Vector3(-8, 0.5, 1) },
    { start: new THREE.Vector3(4, 0.5, -6), end: new THREE.Vector3(8, 0.5, 1) },
    { start: new THREE.Vector3(-5.5, 0.5, 6), end: new THREE.Vector3(5.0, 0.5, 6) }
  ];

  const redRailMat = new THREE.MeshStandardMaterial({ color: 0xd93829, roughness: 0.4 });
  const woodDeckMat = new THREE.MeshStandardMaterial({ color: 0xc9966b, roughness: 0.7 });

  bridgePairs.forEach((pair) => {
    const bridgeGroup = new THREE.Group();
    const length = pair.start.distanceTo(pair.end);
    const midPoint = new THREE.Vector3().addVectors(pair.start, pair.end).multiplyScalar(0.5);

    const deckMesh = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.25, length), woodDeckMat);
    deckMesh.castShadow = true;
    deckMesh.receiveShadow = true;
    bridgeGroup.add(deckMesh);

    [-1.05, 1.05].forEach((sideX) => {
      const topRailGeo = new THREE.BoxGeometry(0.15, 0.15, length);
      const topRail = new THREE.Mesh(topRailGeo, redRailMat);
      topRail.position.set(sideX, 0.85, 0);
      topRail.castShadow = true;
      bridgeGroup.add(topRail);

      const midRail = new THREE.Mesh(topRailGeo, redRailMat);
      midRail.position.set(sideX, 0.45, 0);
      midRail.castShadow = true;
      bridgeGroup.add(midRail);

      const postCount = 5;
      for (let i = 0; i <= postCount; i++) {
        const zPos = -length / 2 + (length / postCount) * i;
        const postMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.95, 8), redRailMat);
        postMesh.position.set(sideX, 0.48, zPos);
        postMesh.castShadow = true;
        bridgeGroup.add(postMesh);
      }
    });

    bridgeGroup.position.copy(midPoint);
    bridgeGroup.position.y += 0.12;
    bridgeGroup.lookAt(pair.end.x, pair.end.y + 0.12, pair.end.z);
    scene.add(bridgeGroup);
  });
}

// 建立神隱少女風格鳥居的函式（並為左右兩根柱子加入碰撞阻擋，中間門洞可穿過）
function createTorii(x, y, z) {
  const torii = new THREE.Group();
  const vermilionMat = new THREE.MeshStandardMaterial({ color: 0xd93829, roughness: 0.45 });
  const blackMat = new THREE.MeshStandardMaterial({ color: 0x2b2b2b, roughness: 0.6 });

  [-2.2, 2.2].forEach((px) => {
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, 4.8, 12), vermilionMat);
    pillar.position.set(px, 2.4, 0);
    pillar.castShadow = true;
    pillar.receiveShadow = true;
    torii.add(pillar);

    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.38, 0.6, 12), blackMat);
    base.position.set(px, 0.3, 0);
    base.castShadow = true;
    torii.add(base);

    // 註冊鳥居左右柱礎的圓形碰撞體，避免穿過柱子
    addStaticCircleCollider(
      x + px,
      z,
      0.42,
      '朱紅鳥居',
      '這座朱紅鳥居連接著現世與不可思議的浮島小鎮，穿過鳥居時記得深呼吸喔！'
    );
  });

  const kasagiTop = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.25, 0.65), blackMat);
  kasagiTop.position.set(0, 4.9, 0);
  kasagiTop.castShadow = true;
  torii.add(kasagiTop);

  const shimaki = new THREE.Mesh(new THREE.BoxGeometry(6.0, 0.32, 0.52), vermilionMat);
  shimaki.position.set(0, 4.62, 0);
  shimaki.castShadow = true;
  torii.add(shimaki);

  const nuki = new THREE.Mesh(new THREE.BoxGeometry(5.4, 0.26, 0.32), vermilionMat);
  nuki.position.set(0, 3.6, 0);
  nuki.castShadow = true;
  torii.add(nuki);

  const gakuzuka = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.9, 0.36), vermilionMat);
  gakuzuka.position.set(0, 4.1, 0);
  gakuzuka.castShadow = true;
  torii.add(gakuzuka);

  torii.position.set(x, y, z);
  scene.add(torii);
}

// 動態繪製白底黑字「油」字旗幟貼圖的函式
function createYuFlagTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#faf8f2';
  ctx.fillRect(0, 0, 128, 128);

  ctx.strokeStyle = '#1f1f1f';
  ctx.lineWidth = 6;
  ctx.strokeRect(6, 6, 116, 116);
  ctx.beginPath();
  ctx.arc(64, 64, 44, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = '#1f1f1f';
  ctx.font = 'bold 54px serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('油', 64, 68);

  return new THREE.CanvasTexture(canvas);
}

// 參考圖片建立神隱少女「油屋」造型房屋的函式（含通關金色發光光環與碰撞盒）
function createBathhouse(x, y, z) {
  const bathhouse = new THREE.Group();

  const stoneBaseMat = new THREE.MeshStandardMaterial({ color: 0xd6d3cb, roughness: 0.85 });
  const redWallMat = new THREE.MeshStandardMaterial({ color: 0xe34234, roughness: 0.55 });
  const darkWoodMat = new THREE.MeshStandardMaterial({ color: 0x4a3525, roughness: 0.7 });
  const greenRoofMat = new THREE.MeshStandardMaterial({ color: 0x2e9e75, roughness: 0.45 });
  const goldTrimMat = new THREE.MeshStandardMaterial({ color: 0xf2c94c, roughness: 0.35 });
  const whiteTowerMat = new THREE.MeshStandardMaterial({ color: 0xf5f2eb, roughness: 0.6 });

  const stoneBase = new THREE.Mesh(new THREE.BoxGeometry(3.8, 1.8, 3.4), stoneBaseMat);
  stoneBase.position.set(0, 0.9, 0);
  stoneBase.castShadow = true;
  stoneBase.receiveShadow = true;
  bathhouse.add(stoneBase);

  const mainBody = new THREE.Mesh(new THREE.BoxGeometry(3.4, 2.8, 3.0), redWallMat);
  mainBody.position.set(0, 3.2, 0);
  mainBody.castShadow = true;
  mainBody.receiveShadow = true;
  bathhouse.add(mainBody);

  const porchBase = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.6, 1.4), redWallMat);
  porchBase.position.set(0, 0.8, 2.1);
  porchBase.castShadow = true;
  bathhouse.add(porchBase);

  const porchRoof = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.22, 1.7), greenRoofMat);
  porchRoof.position.set(0, 1.7, 2.1);
  porchRoof.castShadow = true;
  bathhouse.add(porchRoof);

  [2.5, 3.4, 4.1].forEach((wy) => {
    const winBand = new THREE.Mesh(new THREE.BoxGeometry(3.55, 0.35, 3.15), darkWoodMat);
    winBand.position.set(0, wy, 0);
    winBand.castShadow = true;
    bathhouse.add(winBand);
  });

  const midRoof = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.25, 3.8), greenRoofMat);
  midRoof.position.set(0, 4.55, 0);
  midRoof.castShadow = true;
  bathhouse.add(midRoof);

  const topRoof = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.32, 4.3), greenRoofMat);
  topRoof.position.set(0, 5.2, 0);
  topRoof.castShadow = true;
  bathhouse.add(topRoof);

  const upperRoofSlope = new THREE.Mesh(new THREE.ConeGeometry(2.9, 1.1, 4), greenRoofMat);
  upperRoofSlope.position.set(0, 5.85, 0);
  upperRoofSlope.rotation.y = Math.PI / 4;
  upperRoofSlope.castShadow = true;
  bathhouse.add(upperRoofSlope);

  const cupola = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.65, 1.1, 8), whiteTowerMat);
  cupola.position.set(0, 6.65, 0);
  cupola.castShadow = true;
  bathhouse.add(cupola);

  const spireRoof = new THREE.Mesh(new THREE.ConeGeometry(0.85, 1.1, 8), greenRoofMat);
  spireRoof.position.set(0, 7.75, 0);
  spireRoof.castShadow = true;
  bathhouse.add(spireRoof);

  const finial = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.05, 0.7, 6), goldTrimMat);
  finial.position.set(0, 8.6, 0);
  bathhouse.add(finial);

  const chimBase = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.52, 1.2, 10), stoneBaseMat);
  chimBase.position.set(-2.5, 0.6, -0.4);
  chimBase.castShadow = true;
  bathhouse.add(chimBase);

  const chimPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.34, 6.6, 12), stoneBaseMat);
  chimPipe.position.set(-2.5, 4.4, -0.4);
  chimPipe.castShadow = true;
  bathhouse.add(chimPipe);

  const chimRim = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.16, 12), darkWoodMat);
  chimRim.position.set(-2.5, 7.65, -0.4);
  bathhouse.add(chimRim);

  const connector = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 1.0, 8), darkWoodMat);
  connector.position.set(-2.0, 1.6, -0.4);
  connector.rotation.z = Math.PI / 2;
  bathhouse.add(connector);

  const flagPole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.3, 6), darkWoodMat);
  flagPole.position.set(-1.1, 3.6, 1.85);
  flagPole.rotation.x = 0.45;
  bathhouse.add(flagPole);

  const flagTex = createYuFlagTexture();
  const flagMat = new THREE.MeshStandardMaterial({ map: flagTex, roughness: 0.5 });
  const flagMesh = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.85, 0.04), flagMat);
  flagMesh.position.set(-1.1, 3.55, 2.2);
  flagMesh.castShadow = true;
  bathhouse.add(flagMesh);

  // 建立三題完成後才會亮起的「油屋通關引導發光環」
  const beaconGroup = new THREE.Group();
  const ringGeo = new THREE.RingGeometry(2.6, 3.3, 32);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xffd166,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.85
  });
  const ringMesh = new THREE.Mesh(ringGeo, ringMat);
  ringMesh.rotation.x = -Math.PI / 2;
  ringMesh.position.y = 0.06;
  beaconGroup.add(ringMesh);

  // 加上照亮油屋的金色點光源
  const beaconLight = new THREE.PointLight(0xffd166, 2.2, 14);
  beaconLight.position.set(0, 3.5, 2.2);
  beaconGroup.add(beaconLight);

  // 預設先隱藏發光光環，等三題數學皆答對後才顯示
  beaconGroup.visible = false;
  bathhouse.add(beaconGroup);
  bathhouseBeacon = beaconGroup;

  bathhouse.position.set(x, y, z);
  bathhouse.rotation.y = -0.35;
  scene.add(bathhouse);

  // 註冊油屋本體與煙囪的碰撞體，確保玩家無法穿進油屋牆壁內部
  addStaticBoxCollider(
    x,
    z,
    2.1,
    1.95,
    -0.35,
    '油屋大浴場',
    '湯婆婆經營的「油屋」正冒著溫暖的藥草浴蒸氣，鍋爐爺爺在地下室忙著燒水呢！'
  );
  addStaticCircleCollider(
    x - 2.3,
    z + 0.4,
    0.55,
    '油屋大煙囪',
    '高聳的鍋爐煙囪不停冒出白煙，代表油屋裡今晚有很多神明客人正在泡湯！'
  );
}

// 建立多邊形楓葉樹與櫻花樹的函式（並自動註冊樹幹碰撞體）
function createSeasonalTree(x, y, z, treeType = 'sakura') {
  const tree = new THREE.Group();

  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.35, 2.2, 8),
    new THREE.MeshStandardMaterial({ color: 0x6e472b, roughness: 0.9 })
  );
  trunk.position.y = 1.1;
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  tree.add(trunk);

  const leafColor = treeType === 'maple' ? 0xe86f2c : 0xffb7c5;
  const leafMat = new THREE.MeshStandardMaterial({
    color: leafColor,
    roughness: 0.72,
    flatShading: true
  });

  [
    { radius: 1.35, pos: [0, 2.7, 0] },
    { radius: 0.95, pos: [-0.75, 2.3, 0.4] },
    { radius: 0.85, pos: [0.7, 2.4, -0.35] }
  ].forEach((spec) => {
    const polyMesh = new THREE.Mesh(new THREE.IcosahedronGeometry(spec.radius, 1), leafMat);
    polyMesh.position.set(...spec.pos);
    polyMesh.castShadow = true;
    polyMesh.receiveShadow = true;
    tree.add(polyMesh);
  });

  tree.position.set(x, y, z);
  scene.add(tree);

  // 註冊樹幹的實體碰撞半徑，防止玩家穿過樹幹
  const treeName = treeType === 'maple' ? '橘色楓葉樹' : '粉色櫻花樹';
  const treeMsg = treeType === 'maple'
    ? '秋風吹過橘紅色的楓葉樹梢，沙沙作響的聲音讓人覺得好放鬆。'
    : '粉嫩的櫻花在浮島上四季盛開，花瓣香氣隨著海風輕輕飄散。';
  addStaticCircleCollider(x, z, 0.45, treeName, treeMsg);
}

// 建立公園長椅的函式（並自動註冊長椅矩形碰撞體）
function createBench(x, y, z, rotY = 0) {
  const bench = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({ color: 0xd49b6a, roughness: 0.7 });
  const ironMat = new THREE.MeshStandardMaterial({ color: 0x3b3b3b, roughness: 0.5 });

  const seat = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.12, 0.65), woodMat);
  seat.position.set(0, 0.45, 0);
  seat.castShadow = true;
  seat.receiveShadow = true;
  bench.add(seat);

  const back = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.55, 0.1), woodMat);
  back.position.set(0, 0.8, -0.28);
  back.rotation.x = -0.15;
  back.castShadow = true;
  bench.add(back);

  [[-0.75, 0.22], [0.75, 0.22], [-0.75, -0.22], [0.75, -0.22]].forEach(([lx, lz]) => {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.45, 8), ironMat);
    leg.position.set(lx, 0.225, lz);
    leg.castShadow = true;
    bench.add(leg);
  });

  bench.position.set(x, y, z);
  bench.rotation.y = rotY;
  scene.add(bench);

  // 註冊長椅矩形碰撞體，防止玩家穿越長椅
  addStaticBoxCollider(
    x,
    z,
    0.92,
    0.36,
    rotY,
    '木頭觀海長椅',
    '坐在這張木頭長椅上吹著淡藍色的海風，看著無臉男跟小精靈散步真愜意！'
  );
}

// 建立復古庭園路燈的函式（並自動註冊燈柱碰撞體）
function createLampPost(x, y, z) {
  const lamp = new THREE.Group();
  const postMat = new THREE.MeshStandardMaterial({ color: 0x2f3e46, roughness: 0.4 });
  const glowMat = new THREE.MeshStandardMaterial({
    color: 0xffea9f,
    emissive: 0xffaa33,
    emissiveIntensity: 0.75
  });

  const base = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.25, 0.45), postMat);
  base.position.y = 0.125;
  base.castShadow = true;
  lamp.add(base);

  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 2.6, 10), postMat);
  pole.position.y = 1.4;
  pole.castShadow = true;
  lamp.add(pole);

  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 12), glowMat);
  bulb.position.y = 2.85;
  lamp.add(bulb);

  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.38, 0.25, 8), postMat);
  cap.position.y = 3.15;
  cap.castShadow = true;
  lamp.add(cap);

  lamp.position.set(x, y, z);
  scene.add(lamp);

  // 註冊路燈底座碰撞體
  addStaticCircleCollider(
    x,
    z,
    0.32,
    '暖光庭園路燈',
    '這盞路燈會自動為過橋的旅人點亮溫暖的黃光，就算起霧也不會迷路。'
  );
}

// 在 3 塊方形平台上配置楓葉樹、櫻花樹、長椅與路燈的函式
function populatePropsAndTrees() {
  createSeasonalTree(-4.2, 0.5, -14.5, 'maple');
  createSeasonalTree(4.3, 0.5, -14.0, 'sakura');
  createLampPost(-3.2, 0.5, -9.5);
  createLampPost(3.2, 0.5, -9.5);

  createSeasonalTree(-13.8, 0.5, 3.5, 'sakura');
  createSeasonalTree(-13.5, 0.5, 8.8, 'maple');
  createBench(-10.5, 0.5, 8.5, 0.4);
  createLampPost(-7.5, 0.5, 3.5);

  createSeasonalTree(14.8, 0.5, 9.5, 'sakura');
  createSeasonalTree(7.2, 0.5, 9.8, 'maple');
  createBench(11.0, 0.5, 10.2, 0);
  createLampPost(7.0, 0.5, 3.2);
}

// 為任務 NPC（無臉男、小精靈、橘色小狗）加上金色發光標示光環與點光源的函式
function attachQuestGlow(characterGroup) {
  const glowGroup = new THREE.Group();

  // 腳下發光魔法陣圓環
  const ringGeo = new THREE.RingGeometry(0.45, 0.72, 24);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xffd166,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.9
  });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.05;
  glowGroup.add(ring);

  // 頭頂懸浮發光小菱形標記（八面體）
  const markerGeo = new THREE.OctahedronGeometry(0.16, 0);
  const markerMat = new THREE.MeshBasicMaterial({ color: 0xffe066 });
  const marker = new THREE.Mesh(markerGeo, markerMat);
  marker.position.y = 2.05;
  glowGroup.add(marker);

  // 柔和金色點光源照亮角色周圍
  const light = new THREE.PointLight(0xffd166, 1.4, 5.5);
  light.position.y = 1.2;
  glowGroup.add(light);

  characterGroup.add(glowGroup);
  characterGroup.userData.questGlow = glowGroup;
  characterGroup.userData.questMarker = marker;
}

// 建立一般路人或「小角精靈飛行路人」的函式
function createCharacterMesh(isHornedFairy) {
  const charGroup = new THREE.Group();

  const bodyColor = isHornedFairy ? 0xa984de : (Math.random() > 0.5 ? 0xe06d53 : 0x4a7c9b);
  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.26, 0.75, 10),
    new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.6 })
  );
  body.position.y = 0.45;
  body.castShadow = true;
  charGroup.add(body);

  const head = new THREE.Mesh(
    new THREE.SphereGeometry(0.22, 12, 12),
    new THREE.MeshStandardMaterial({ color: 0xffe0c2, roughness: 0.5 })
  );
  head.position.y = 1.0;
  head.castShadow = true;
  charGroup.add(head);

  if (isHornedFairy) {
    const hornMat = new THREE.MeshStandardMaterial({ color: 0xfff3d1, roughness: 0.4 });
    const hornGeo = new THREE.ConeGeometry(0.05, 0.18, 8);
    const leftHorn = new THREE.Mesh(hornGeo, hornMat);
    leftHorn.position.set(-0.1, 1.22, 0.04);
    leftHorn.rotation.z = 0.25;
    charGroup.add(leftHorn);

    const rightHorn = new THREE.Mesh(hornGeo, hornMat);
    rightHorn.position.set(0.1, 1.22, 0.04);
    rightHorn.rotation.z = -0.25;
    charGroup.add(rightHorn);

    const wingMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.3,
      transparent: true,
      opacity: 0.9
    });
    const wingGeo = new THREE.BoxGeometry(0.55, 0.06, 0.28);
    const leftWing = new THREE.Mesh(wingGeo, wingMat);
    leftWing.position.set(-0.35, 0.75, -0.1);
    leftWing.castShadow = true;
    charGroup.add(leftWing);

    const rightWing = new THREE.Mesh(wingGeo, wingMat);
    rightWing.position.set(0.35, 0.75, -0.1);
    rightWing.castShadow = true;
    charGroup.add(rightWing);

    charGroup.userData.leftWing = leftWing;
    charGroup.userData.rightWing = rightWing;
  }

  return charGroup;
}

// 建立神隱少女經典角色「無臉男」的函式
function createNoFaceMesh() {
  const noFace = new THREE.Group();
  const cloakMat = new THREE.MeshStandardMaterial({ color: 0x1e1e24, roughness: 0.85 });
  const maskMat = new THREE.MeshStandardMaterial({ color: 0xf7f7f2, roughness: 0.4 });
  const markMat = new THREE.MeshStandardMaterial({ color: 0x8e6bbf, roughness: 0.5 });
  const holeMat = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.9 });

  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.36, 1.72, 14), cloakMat);
  body.position.y = 0.9;
  body.castShadow = true;
  noFace.add(body);

  const hood = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 12), cloakMat);
  hood.position.y = 1.76;
  noFace.add(hood);

  const maskGeo = new THREE.SphereGeometry(0.2, 14, 14);
  maskGeo.scale(0.85, 1.25, 0.45);
  const mask = new THREE.Mesh(maskGeo, maskMat);
  mask.position.set(0, 1.54, 0.19);
  noFace.add(mask);

  [-0.07, 0.07].forEach((ex) => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 8), holeMat);
    eye.position.set(ex, 1.58, 0.27);
    noFace.add(eye);

    const mark = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.14, 0.02), markMat);
    mark.position.set(ex, 1.57, 0.265);
    noFace.add(mark);
  });

  const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.022, 0.02), holeMat);
  mouth.position.set(0, 1.43, 0.27);
  noFace.add(mouth);

  noFace.traverse((child) => {
    child.frustumCulled = false;
  });

  return noFace;
}

// 建立可愛三花小貓的函式
function createCatMesh() {
  const cat = new THREE.Group();
  const furMat = new THREE.MeshStandardMaterial({ color: 0xfff5e4, roughness: 0.7 });
  const patchMat = new THREE.MeshStandardMaterial({ color: 0xe68a3e, roughness: 0.7 });
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x1f1f1f, roughness: 0.3 });

  const body = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.24, 0.44), furMat);
  body.position.set(0, 0.22, 0);
  body.castShadow = true;
  cat.add(body);

  const spot = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.12, 0.22), patchMat);
  spot.position.set(0, 0.29, -0.05);
  cat.add(spot);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 12), furMat);
  head.position.set(0, 0.38, 0.24);
  head.castShadow = true;
  cat.add(head);

  [-0.1, 0.1].forEach((earX, i) => {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.14, 6), i === 0 ? patchMat : furMat);
    ear.position.set(earX, 0.54, 0.24);
    ear.rotation.z = i === 0 ? 0.2 : -0.2;
    cat.add(ear);

    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 8), eyeMat);
    eye.position.set(earX * 0.7, 0.4, 0.4);
    cat.add(eye);
  });

  [[-0.09, 0.14], [0.09, 0.14], [-0.09, -0.14], [0.09, -0.14]].forEach(([lx, lz]) => {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.16, 8), furMat);
    leg.position.set(lx, 0.08, lz);
    leg.castShadow = true;
    cat.add(leg);
  });

  const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.035, 0.34, 8), patchMat);
  tail.position.set(0, 0.36, -0.26);
  tail.rotation.x = -0.6;
  cat.add(tail);
  cat.userData.tail = tail;

  return cat;
}

// 建立活潑橘色柴犬小狗的函式
function createDogMesh() {
  const dog = new THREE.Group();
  const shibaMat = new THREE.MeshStandardMaterial({ color: 0xe67e22, roughness: 0.75 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xfffaf0, roughness: 0.75 });
  const blackMat = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.3 });

  const body = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.28, 0.5), shibaMat);
  body.position.set(0, 0.25, 0);
  body.castShadow = true;
  dog.add(body);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 12), shibaMat);
  head.position.set(0, 0.43, 0.26);
  head.castShadow = true;
  dog.add(head);

  const snout = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.11, 0.14), whiteMat);
  snout.position.set(0, 0.39, 0.43);
  dog.add(snout);

  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 8), blackMat);
  nose.position.set(0, 0.43, 0.5);
  dog.add(nose);

  [-0.11, 0.11].forEach((ex, i) => {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.14, 6), shibaMat);
    ear.position.set(ex, 0.6, 0.24);
    ear.rotation.z = i === 0 ? 0.18 : -0.18;
    dog.add(ear);

    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 8), blackMat);
    eye.position.set(ex * 0.7, 0.46, 0.43);
    dog.add(eye);
  });

  [[-0.1, 0.16], [0.1, 0.16], [-0.1, -0.16], [0.1, -0.16]].forEach(([lx, lz]) => {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.18, 8), whiteMat);
    leg.position.set(lx, 0.09, lz);
    leg.castShadow = true;
    dog.add(leg);
  });

  const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.26, 8), shibaMat);
  tail.position.set(0, 0.4, -0.26);
  tail.rotation.x = -0.45;
  dog.add(tail);
  dog.userData.tail = tail;

  return dog;
}

// 沿著多節點路徑計算目前平滑座標與目標點的安全工具函式
function samplePath(waypoints, t) {
  const safeT = Math.max(0, Math.min(0.999999, Number.isFinite(t) ? t : 0));
  const segCount = waypoints.length - 1;
  const scaled = safeT * segCount;
  const idx = Math.floor(scaled);
  const localT = scaled - idx;
  const pos = new THREE.Vector3().lerpVectors(waypoints[idx], waypoints[idx + 1], localT);
  return { pos, segStart: waypoints[idx], segEnd: waypoints[idx + 1] };
}

// 建立所有 NPC 角色（包含 3 位發光任務 NPC 與一般休閒 NPC）的函式
function createTravelers() {
  travelers = [];
  const configs = [
    {
      // 任務 NPC 1：小角精靈 A（過橋飛行精靈，帶發光任務標記）
      id: 'fairy',
      name: '小角精靈',
      type: 'fairy',
      questId: 'fairy',
      radius: 0.42,
      loop: false,
      chatLines: [
        '呼～剛剛飛過紅橋的時候風好舒服呀！謝謝你幫我解開數學謎題！',
        '油屋頂樓的綠色屋瓦在陽光下閃閃發光，你一定要上去看看喔！'
      ],
      waypoints: [
        new THREE.Vector3(-10.5, 1.15, 5.5),
        new THREE.Vector3(-8.0, 1.25, 1.0),
        new THREE.Vector3(-4.0, 1.25, -6.0),
        new THREE.Vector3(-1.8, 1.15, -10.5)
      ],
      speed: 0.0018
    },
    {
      // 休閒 NPC：小角精靈 B（無任務，純閒話家常）
      id: 'fairy_b',
      name: '紫斗篷小精靈',
      type: 'fairy',
      questId: null,
      radius: 0.4,
      loop: false,
      chatLines: [
        '我最喜歡在橘色楓葉樹和粉色櫻花樹之間飛來飛去了！',
        '聽說無臉男、橘色小狗跟我的姊妹都有數學題目要考考旅人呢。'
      ],
      waypoints: [
        new THREE.Vector3(8.5, 1.15, 8.2),
        new THREE.Vector3(8.0, 1.25, 1.0),
        new THREE.Vector3(4.0, 1.25, -6.0),
        new THREE.Vector3(1.5, 1.15, -9.2)
      ],
      speed: 0.0015
    },
    {
      // 休閒 NPC：紅橋散步路人
      id: 'walker',
      name: '浮島散步旅人',
      type: 'walker',
      questId: null,
      radius: 0.38,
      loop: false,
      chatLines: [
        '這三座紅欄杆木橋把整座海上小鎮連在一起，走起來特別有儀式感。',
        '試著把滑鼠往下拖曳平視島嶼，還可以看到平台底下的泥土和岩石層喔！'
      ],
      waypoints: [
        new THREE.Vector3(-8.5, 0.5, 6.0),
        new THREE.Vector3(-5.5, 0.62, 6.0),
        new THREE.Vector3(5.0, 0.62, 6.0),
        new THREE.Vector3(7.5, 0.5, 7.8)
      ],
      speed: 0.0024
    },
    {
      // 任務 NPC 2：無臉男（穿梭三座島嶼，帶發光任務標記）
      id: 'noface',
      name: '無臉男',
      type: 'noface',
      questId: 'noface',
      radius: 0.46,
      loop: true,
      chatLines: [
        '「……啊……啊……（無臉男開心地點點頭，遞給你一顆閃亮的金平糖）」',
        '「……油屋……泡湯……很舒服……（無臉男指著油屋的方向）」'
      ],
      waypoints: [
        new THREE.Vector3(0.0, 0.54, -10.2),
        new THREE.Vector3(-4.0, 0.66, -6.0),
        new THREE.Vector3(-8.0, 0.66, 1.0),
        new THREE.Vector3(-9.5, 0.54, 6.0),
        new THREE.Vector3(-5.5, 0.66, 6.0),
        new THREE.Vector3(5.0, 0.66, 6.0),
        new THREE.Vector3(7.6, 0.54, 7.8),
        new THREE.Vector3(8.0, 0.66, 1.0),
        new THREE.Vector3(4.0, 0.66, -6.0),
        new THREE.Vector3(0.0, 0.54, -10.2)
      ],
      speed: 0.001
    },
    {
      // 休閒 NPC：三花小貓
      id: 'cat',
      name: '三花小貓咪',
      type: 'cat',
      questId: null,
      radius: 0.34,
      loop: false,
      chatLines: [
        '喵嗚～長椅旁邊曬太陽最舒服了，你有看到右邊島上的橘色小狗嗎？',
        '喵～櫻花花瓣掉在草地上軟綿綿的！'
      ],
      waypoints: [
        new THREE.Vector3(-12.2, 0.5, 7.5),
        new THREE.Vector3(-9.2, 0.5, 7.8),
        new THREE.Vector3(-8.8, 0.5, 4.5)
      ],
      speed: 0.0028
    },
    {
      // 任務 NPC 3：橘色小狗（在油屋島前庭，帶發光任務標記）
      id: 'dog',
      name: '橘色小狗',
      type: 'dog',
      questId: 'dog',
      radius: 0.36,
      loop: false,
      chatLines: [
        '汪汪！你好厲害，這麼快就算出我的骨頭數量了！',
        '汪！油屋就在我身後，那裡可是整個浮島最熱鬧的地方喔！'
      ],
      waypoints: [
        new THREE.Vector3(12.8, 0.5, 9.2),
        new THREE.Vector3(8.5, 0.5, 8.8),
        new THREE.Vector3(6.2, 0.58, 6.0)
      ],
      speed: 0.003
    }
  ];

  configs.forEach((cfg, idx) => {
    let mesh;
    if (cfg.type === 'fairy') mesh = createCharacterMesh(true);
    else if (cfg.type === 'walker') mesh = createCharacterMesh(false);
    else if (cfg.type === 'noface') mesh = createNoFaceMesh();
    else if (cfg.type === 'cat') mesh = createCatMesh();
    else if (cfg.type === 'dog') mesh = createDogMesh();

    // 若為三個指定任務 NPC，加上金色發光標示
    if (cfg.questId) {
      attachQuestGlow(mesh);
    }

    scene.add(mesh);
    travelers.push({
      id: cfg.id,
      name: cfg.name,
      mesh: mesh,
      type: cfg.type,
      questId: cfg.questId,
      questSolved: false,
      radius: cfg.radius,
      chatLines: cfg.chatLines,
      loop: cfg.loop || false,
      waypoints: cfg.waypoints,
      progress: cfg.type === 'noface' ? 0 : (idx * 0.18) % 1.0,
      direction: 1,
      speed: cfg.speed,
      phase: idx * 1.4
    });
  });
}

// 當玩家答對特定 NPC 的數學題後，熄滅該 NPC 身上的任務光芒
function extinguishNpcGlow(questId) {
  const npc = travelers.find((t) => t.questId === questId);
  if (npc) {
    npc.questSolved = true;
    if (npc.mesh.userData.questGlow) {
      npc.mesh.userData.questGlow.visible = false;
    }
  }
}

// 開啟油屋通關發光引導光環的函式
function activateBathhouseGlow() {
  if (bathhouseBeacon) {
    bathhouseBeacon.visible = true;
  }
}

// 每一幀更新所有 NPC 移動姿態（當正在答題或對話時暫停該角色移動方便互動）
function updateTravelers(timeSec, isPaused) {
  travelers.forEach((t) => {
    t.mesh.visible = true;

    // 若尚未解答任務，讓頭頂發光菱形標記旋轉並上下浮動
    if (t.questId && !t.questSolved && t.mesh.userData.questMarker) {
      t.mesh.userData.questMarker.rotation.y = timeSec * 2.5;
      t.mesh.userData.questMarker.position.y = 2.05 + Math.sin(timeSec * 4.0) * 0.12;
    }

    // 若視窗開啟暫停移動，角色保持原地等待玩家
    if (isPaused) return;

    if (t.loop) {
      t.progress += t.speed;
      if (t.progress >= 1.0) t.progress -= 1.0;
    } else {
      t.progress += t.speed * t.direction;
      if (t.progress >= 1) {
        t.progress = 1;
        t.direction = -1;
      } else if (t.progress <= 0) {
        t.progress = 0;
        t.direction = 1;
      }
    }

    const { pos, segStart, segEnd } = samplePath(t.waypoints, t.progress);

    // 防止 NPC 移動時直接撞進玩家身體裡
    if (playerMesh && Math.hypot(pos.x - playerState.x, pos.z - playerState.z) < t.radius + playerState.radius) {
      return;
    }

    t.mesh.position.copy(pos);

    const lookTarget = t.direction === 1 ? segEnd : segStart;
    t.mesh.lookAt(lookTarget.x, t.mesh.position.y, lookTarget.z);

    if (t.type === 'fairy') {
      t.mesh.position.y += Math.sin(timeSec * 3.5 + t.phase) * 0.14;
      const flapAngle = Math.sin(timeSec * 13.0 + t.phase) * 0.45;
      t.mesh.userData.leftWing.rotation.z = flapAngle;
      t.mesh.userData.rightWing.rotation.z = -flapAngle;
    } else if (t.type === 'noface') {
      t.mesh.position.y += Math.abs(Math.sin(timeSec * 3.0 + t.phase)) * 0.025;
      t.mesh.rotation.z = Math.sin(timeSec * 2.5 + t.phase) * 0.035;
    } else if (t.type === 'cat' || t.type === 'dog') {
      t.mesh.position.y += Math.abs(Math.sin(timeSec * 11.0 + t.phase)) * 0.06;
      if (t.mesh.userData.tail) {
        t.mesh.userData.tail.rotation.z = Math.sin(timeSec * 10.0 + t.phase) * 0.35;
      }
    } else {
      t.mesh.position.y += Math.abs(Math.sin(timeSec * 8.0 + t.phase)) * 0.08;
    }
  });
}