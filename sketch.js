// 攝影機水平旋轉角度（預設為 Math.PI / 4，即右上方 45 度方向）
let camAzimuth = Math.PI / 4;
// 攝影機垂直俯仰角（預設約 0.62 弧度俯視，最低可調至 0.02 弧度平視島嶼地層與油屋）
let camElevation = 0.62;
// 控制縮放的 viewSize 變數（透過滑鼠滾輪調整此數值）
let viewSize = 38;
// 記錄滑鼠左鍵按下拖曳時的起始 X 與 Y 座標
let prevMouseX = 0;
let prevMouseY = 0;
// 記錄目前是否正在按住滑鼠左鍵旋轉視角
let isDragging = false;
// 記錄遊戲是否已正式開始
let isGameStarted = false;

// 儲存玩家目前在創建視窗選擇的角色外觀設定
let selectedOptions = {
  nickname: '小千尋',
  hairStyle: 'short',
  hairColor: '#3b2f2f',
  expression: 'smile',
  outfitStyle: 'yuya',
  outfitColor: '#e35d6a'
};

// 任務與通關進度狀態管理物件
let questState = {
  solved: { noface: false, fairy: false, dog: false }, // 三個 NPC 是否已答題成功
  allSolved: false,                                    // 是否已集滿三顆印章
  gameCleared: false,                                  // 是否已抵達發光油屋並完成通關
  activeQuizNpcId: null,                               // 目前正在開啟答題視窗的 NPC ID
  quizCooldownUntil: 0,                                // 關閉答題視窗後的短暫冷卻時間（避免立刻重覆彈出）
  isModalOpen: false,                                  // 目前是否有答題、通關或對話視窗開啟中
  nearbyInteractable: null                             // 目前玩家身邊可進行閒話家常的對象
};

// 定義三位發光任務 NPC 的簡單趣味數學題庫
const NPC_MATH_QUIZZES = {
  noface: {
    title: '✦ 無臉男的砂金算術題 ✦',
    question: '無臉男左手捧著 14 顆閃亮砂金，右手又變出了 9 顆砂金，請問無臉男總共有幾顆砂金呢？',
    answer: 23,
    hint: '提示：把 14 加上 9 就可以得到總數囉！'
  },
  fairy: {
    title: '✦ 小角精靈的飛翔算術題 ✦',
    question: '小角精靈今天飛過紅橋 4 趟，每一趟都會撿到 6 片櫻花花瓣，請問小精靈一共收集了幾片花瓣？',
    answer: 24,
    hint: '提示：4 趟乘以每趟 6 片花瓣（4 × 6）！'
  },
  dog: {
    title: '✦ 橘色小狗的點心算術題 ✦',
    question: '橘色小狗原本藏了 30 根潔牙骨，分給三花小貓 12 根之後，小狗自己還剩下幾根呢？',
    answer: 18,
    hint: '提示：用原本的 30 減去分出去的 12（30 - 12）！'
  }
};

// p5.js 系統初始化函式
function setup() {
  // 建立一個透明的 2D 覆蓋畫布用於顯示操作提示文字，不遮擋底層 Three.js 畫面
  let p5Canvas = createCanvas(windowWidth, windowHeight);
  p5Canvas.position(0, 0);
  p5Canvas.style('pointer-events', 'none');

  // 建立完整的 3D 神隱少女風格場景
  initThreeScene();
  // 綁定角色創建、數學答題、通關與閒話家常 UI 事件
  setupAllUIEvents();
}

// 綁定所有 HTML 視窗按鈕與鍵盤互動事件
function setupAllUIEvents() {
  // 1. 綁定髮色圓點點擊切換
  const hairDots = document.querySelectorAll('#hair-colors .color-dot');
  hairDots.forEach((dot) => {
    dot.addEventListener('click', () => {
      hairDots.forEach((d) => d.classList.remove('active'));
      dot.classList.add('active');
      selectedOptions.hairColor = dot.getAttribute('data-color');
    });
  });

  // 2. 綁定服裝顏色圓點點擊切換
  const outfitDots = document.querySelectorAll('#outfit-colors .color-dot');
  outfitDots.forEach((dot) => {
    dot.addEventListener('click', () => {
      outfitDots.forEach((d) => d.classList.remove('active'));
      dot.classList.add('active');
      selectedOptions.outfitColor = dot.getAttribute('data-color');
    });
  });

  // 3. 綁定「創建完成，進入浮島世界」按鈕
  document.getElementById('start-game-btn').addEventListener('click', () => {
    const nickInput = document.getElementById('player-nickname').value.trim();
    selectedOptions.nickname = nickInput.length > 0 ? nickInput : '浮島旅人';
    selectedOptions.hairStyle = document.getElementById('hair-style').value;
    selectedOptions.expression = document.getElementById('face-expression').value;
    selectedOptions.outfitStyle = document.getElementById('outfit-style').value;

    // 建立玩家專屬 3D 角色
    createCustomPlayer(selectedOptions);

    // 隱藏創建視窗並顯示左上角答題集點卡
    document.getElementById('creator-overlay').style.display = 'none';
    document.getElementById('stamp-card').style.display = 'block';
    isGameStarted = true;
  });

  // 4. 綁定數學答題視窗「送出答案」按鈕
  document.getElementById('quiz-submit-btn').addEventListener('click', submitQuizAnswer);
  // 支援在輸入框直接按 Enter 送出答案
  document.getElementById('quiz-answer-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') submitQuizAnswer();
  });

  // 5. 綁定數學答題視窗「先離開思考一下」按鈕
  document.getElementById('quiz-close-btn').addEventListener('click', () => {
    closeQuizModal();
  });

  // 6. 綁定通關視窗「回到島上繼續閒話家常」按鈕
  document.getElementById('continue-explore-btn').addEventListener('click', () => {
    document.getElementById('victory-overlay').style.display = 'none';
    questState.isModalOpen = false;
  });

  // 7. 綁定閒話家常對話氣泡與提示條點擊事件
  document.getElementById('interact-prompt').addEventListener('click', triggerChatInteraction);
  document.getElementById('chat-close-btn').addEventListener('click', () => {
    document.getElementById('chat-box').style.display = 'none';
    questState.isModalOpen = false;
  });
}

// 開啟指定任務 NPC 的數學題目視窗
function openQuizModal(questId) {
  const quizData = NPC_MATH_QUIZZES[questId];
  if (!quizData) return;

  questState.activeQuizNpcId = questId;
  questState.isModalOpen = true;

  document.getElementById('quiz-npc-title').textContent = quizData.title;
  document.getElementById('quiz-question-text').textContent = quizData.question;
  document.getElementById('quiz-answer-input').value = '';
  document.getElementById('quiz-feedback').textContent = '';
  document.getElementById('quiz-overlay').style.display = 'flex';
  // 自動聚焦輸入框方便玩家直接輸入數字
  setTimeout(() => document.getElementById('quiz-answer-input').focus(), 50);
}

// 關閉數學題目視窗並設定 2.5 秒冷卻，避免玩家貼在 NPC 旁立刻重複彈窗
function closeQuizModal() {
  document.getElementById('quiz-overlay').style.display = 'none';
  questState.activeQuizNpcId = null;
  questState.isModalOpen = false;
  questState.quizCooldownUntil = millis() + 2500;
}

// 驗證玩家輸入的數學答案並更新集點卡進度
function submitQuizAnswer() {
  const qId = questState.activeQuizNpcId;
  if (!qId) return;

  const quizData = NPC_MATH_QUIZZES[qId];
  const userVal = Number(document.getElementById('quiz-answer-input').value);
  const feedbackEl = document.getElementById('quiz-feedback');

  if (Number.isNaN(userVal) || document.getElementById('quiz-answer-input').value.trim() === '') {
    feedbackEl.textContent = '請先輸入一個數字再送出喔！';
    return;
  }

  if (userVal === quizData.answer) {
    // 答題正確！標記該 NPC 已完成並熄滅其身上的光芒
    questState.solved[qId] = true;
    extinguishNpcGlow(qId);

    // 更新左上角集點卡與提示文字
    updateStampCardUI();

    // 關閉數學題目視窗
    closeQuizModal();
  } else {
    // 答錯時顯示友善算術提示
    feedbackEl.style.color = '#d93829';
    feedbackEl.textContent = `答案不太對喔～再算一次看看！${quizData.hint}`;
  }
}

// 更新左上角集點卡印章狀態與下一步引導提示
function updateStampCardUI() {
  const names = { noface: '無臉男', fairy: '小角精靈', dog: '橘色小狗' };
  let solvedCount = 0;

  ['noface', 'fairy', 'dog'].forEach((id) => {
    const slotEl = document.getElementById(`slot-${id}`);
    if (questState.solved[id]) {
      solvedCount++;
      slotEl.classList.add('collected');
      slotEl.innerHTML = `★ ${names[id]}<br><small>已集章</small>`;
    }
  });

  document.getElementById('stamp-count-badge').textContent = `${solvedCount} / 3 枚`;
  const hintEl = document.getElementById('quest-hint-text');

  if (solvedCount === 3) {
    // 三題全數完成：點亮油屋金色光芒並引導玩家前往油屋
    questState.allSolved = true;
    activateBathhouseGlow();
    hintEl.innerHTML = '🎉 <strong>三枚印章集齊！</strong>右前方小島的<strong>油屋</strong>正在發光，快走過去抵達終點吧！';
    hintEl.style.background = '#e3f7ef';
    hintEl.style.borderLeftColor = '#2e9e75';
  } else {
    // 列出尚未挑戰的發光 NPC 名稱作為提示
    const remaining = ['noface', 'fairy', 'dog']
      .filter((id) => !questState.solved[id])
      .map((id) => names[id])
      .join('、');
    hintEl.innerHTML = `提示：還差 <strong>${remaining}</strong> 的印章！尋找島上發光的夥伴靠近答題。`;
  }
}

// 檢查玩家與任務 NPC 的接觸、與發光油屋的通關判定，以及附近的閒話家常對象
function checkInteractionsAndQuests() {
  if (!isGameStarted || !playerMesh || questState.isModalOpen) {
    document.getElementById('interact-prompt').style.display = 'none';
    return;
  }

  const now = millis();
  let closestChatTarget = null;
  let minChatDist = 2.4;

  // 1. 檢查與所有動態 NPC 的距離
  for (let i = 0; i < travelers.length; i++) {
    const t = travelers[i];
    const dist = Math.hypot(playerState.x - t.mesh.position.x, playerState.z - t.mesh.position.z);

    // 若為尚未解答的任務 NPC 且距離小於 1.25（接觸到角色），自動彈出數學題目視窗
    if (t.questId && !t.questSolved && dist < 1.25 && now > questState.quizCooldownUntil) {
      openQuizModal(t.questId);
      return;
    }

    // 記錄距離玩家最近的可閒話家常 NPC
    if (dist < minChatDist) {
      minChatDist = dist;
      closestChatTarget = {
        speaker: t.name,
        lines: t.chatLines
      };
    }
  }

  // 2. 檢查與油屋的距離（三題完成後走至發光油屋即顯示通關畫面與煙火彩帶）
  const distToBathhouse = Math.hypot(playerState.x - BATHHOUSE_POS.x, playerState.z - BATHHOUSE_POS.z);
  if (questState.allSolved && !questState.gameCleared && distToBathhouse < 3.6) {
    questState.gameCleared = true;
    questState.isModalOpen = true;

    // 啟動 3D 煙火與彩色飄帶慶祝特效
    triggerCelebrationEffects();

    // 更新左上角集點卡提示並顯示通關視窗
    document.getElementById('quest-hint-text').innerHTML =
      '🏆 <strong>已圓滿通關！</strong>靠近任何夥伴、鳥居、長椅或油屋按 <strong>[E]</strong> 即可閒話家常。';
    document.getElementById('victory-player-msg').textContent =
      `太棒了，旅人「${selectedOptions.nickname}」！你成功通過了無臉男、小角精靈與橘色小狗的考驗，順利抵達了油屋大浴場！`;
    document.getElementById('victory-overlay').style.display = 'flex';
    return;
  }

  // 3. 檢查與島上靜態物件（鳥居、油屋、樹木、長椅、路燈）的距離以便閒話家常
  if (!closestChatTarget) {
    for (let i = 0; i < staticColliders.length; i++) {
      const col = staticColliders[i];
      const dist = Math.hypot(playerState.x - col.x, playerState.z - col.z);
      const triggerRange = (col.r || 1.8) + 1.4;
      if (dist < triggerRange) {
        closestChatTarget = {
          speaker: `【島上風物】${col.label}`,
          lines: [col.chatText]
        };
        break;
      }
    }
  }

  // 顯示或隱藏下方互動提示條
  questState.nearbyInteractable = closestChatTarget;
  const promptEl = document.getElementById('interact-prompt');
  if (closestChatTarget) {
    promptEl.textContent = `按 [E] 鍵或點擊與「${closestChatTarget.speaker}」互動聊天`;
    promptEl.style.display = 'block';
  } else {
    promptEl.style.display = 'none';
  }
}

// 開啟閒話家常對話氣泡的函式
function triggerChatInteraction() {
  if (!questState.nearbyInteractable || questState.isModalOpen) return;
  const target = questState.nearbyInteractable;
  const randomLine = target.lines[Math.floor(Math.random() * target.lines.length)];

  questState.isModalOpen = true;
  document.getElementById('interact-prompt').style.display = 'none';
  document.getElementById('chat-speaker').textContent = target.speaker;
  document.getElementById('chat-content').textContent = randomLine;
  document.getElementById('chat-box').style.display = 'block';
}

// 偵測鍵盤單次按鍵事件（E 鍵開啟閒話家常、ESC 關閉對話）
function keyPressed() {
  if (!isGameStarted) return;
  if ((key === 'e' || key === 'E') && !questState.isModalOpen && questState.nearbyInteractable) {
    triggerChatInteraction();
  } else if (keyCode === ESCAPE && document.getElementById('chat-box').style.display === 'block') {
    document.getElementById('chat-box').style.display = 'none';
    questState.isModalOpen = false;
  }
}

// 讀取玩家 WASD 或方向鍵輸入，並依據目前攝影機水平角度轉換為世界座標移動方向
function handlePlayerKeyboardInput() {
  if (!isGameStarted || questState.isModalOpen) return { moveX: 0, moveZ: 0 };

  let forwardInput = 0;
  let rightInput = 0;

  if (keyIsDown(87) || keyIsDown(UP_ARROW)) forwardInput += 1;
  if (keyIsDown(83) || keyIsDown(DOWN_ARROW)) forwardInput -= 1;
  if (keyIsDown(68) || keyIsDown(RIGHT_ARROW)) rightInput += 1;
  if (keyIsDown(65) || keyIsDown(LEFT_ARROW)) rightInput -= 1;

  const forwardX = -Math.sin(camAzimuth);
  const forwardZ = -Math.cos(camAzimuth);
  const rightX = Math.cos(camAzimuth);
  const rightZ = -Math.sin(camAzimuth);

  const moveX = forwardX * forwardInput + rightX * rightInput;
  const moveZ = forwardZ * forwardInput + rightZ * rightInput;
  return { moveX, moveZ };
}

// p5.js 每秒 60 幀的主更新迴圈
function draw() {
  if (!camera || !renderer) return;
  clear();

  // 1. 滑鼠游標上下移動：控制攝影機透視視角 (FOV) 由 50 度到 20 度
  let targetFov = constrain(map(mouseY, 0, height, 50, 20), 20, 50);
  camera.fov = targetFov;
  camera.updateProjectionMatrix();

  // 2. 計算攝影機的 3D 球面座標位置（支援從高空俯視一路降至水面平視島嶼）
  let camX = viewSize * Math.cos(camElevation) * Math.sin(camAzimuth);
  let camY = 0.5 + viewSize * Math.sin(camElevation);
  let camZ = viewSize * Math.cos(camElevation) * Math.cos(camAzimuth);

  camera.position.set(camX, camY, camZ);
  let lookAtY = map(camElevation, 0.02, 1.38, 2.2, 0.8);
  camera.lookAt(0, lookAtY, -2);

  // 3. 更新 NPC 角色、玩家移動、任務互動檢測與通關煙火彩帶粒子
  const currentSec = millis() / 1000.0;
  updateTravelers(currentSec, questState.isModalOpen);

  const { moveX, moveZ } = handlePlayerKeyboardInput();
  updatePlayer(currentSec, moveX, moveZ);

  checkInteractionsAndQuests();
  updateCelebrationParticles();

  // 4. 執行 Three.js 3D 場景渲染
  renderer.render(scene, camera);

  // 5. 在右上角繪製精簡的鏡頭與操作控制資訊
  if (isGameStarted) {
    drawCameraHUD(targetFov);
  }
}

// 繪製右上角半透明鏡頭操作提示列（避免與左上角集點卡重疊）
function drawCameraHUD(currentFov) {
  noStroke();
  const boxW = 275;
  const boxX = width - boxW - 16;
  fill(20, 45, 70, 155);
  rect(boxX, 16, boxW, 114, 10);

  fill(255);
  textSize(12.5);
  textAlign(LEFT, TOP);
  text(`旅人：${selectedOptions.nickname}（WASD / 方向鍵移動）`, boxX + 12, 26);
  text(`透視視角 (滑鼠上下): ${currentFov.toFixed(1)}° (50°~20°)`, boxX + 12, 46);
  text(`縮放 viewSize (滾輪): ${viewSize.toFixed(1)}`, boxX + 12, 66);
  text(`俯仰/水平 (左鍵拖曳): ${degrees(camElevation).toFixed(0)}° / ${(degrees(camAzimuth) % 360).toFixed(0)}°`, boxX + 12, 86);
  text(`互動聊天：靠近角色或物件按 [E] 鍵`, boxX + 12, 106);
}

// p5.js 滑鼠按下事件
function mousePressed() {
  if (!isGameStarted || questState.isModalOpen) return;
  if (mouseButton === LEFT) {
    isDragging = true;
    prevMouseX = mouseX;
    prevMouseY = mouseY;
  }
}

// p5.js 滑鼠拖曳事件
function mouseDragged() {
  if (!isGameStarted || questState.isModalOpen) return;
  if (isDragging) {
    let deltaX = mouseX - prevMouseX;
    let deltaY = mouseY - prevMouseY;
    camAzimuth -= deltaX * 0.008;
    camElevation = constrain(camElevation + deltaY * 0.006, 0.02, 1.38);
    prevMouseX = mouseX;
    prevMouseY = mouseY;
  }
}

// p5.js 滑鼠放開事件
function mouseReleased() {
  isDragging = false;
}

// p5.js 滑鼠滾輪事件
function mouseWheel(event) {
  if (!isGameStarted || questState.isModalOpen) return;
  viewSize += event.delta * 0.02;
  viewSize = constrain(viewSize, 12, 80);
  return false;
}

// p5.js 視窗大小改變事件
function windowResized() {
  resizeCanvas(windowWidth, windowHeight);
  if (camera && renderer) {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  }
}