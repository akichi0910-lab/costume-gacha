/**
 * キャラ衣装ガチャ UIアプリケーション
 */

(function () {
  const DATA = window.COSTUME_DATA;
  const ENGINE = window.COSTUME_ENGINE;
  const STORAGE_KEY_FAV = "costume_gacha_favorites_v1";
  const STORAGE_KEY_HIST = "costume_gacha_history_v1";
  const STORAGE_KEY_PRESETS = "costume_gacha_presets_v1";

  const ARRANGE_HINTS = {
    royal: "タグ相性の高い候補を優先。統一感のある結果が出やすいです。",
    arrange: "基本を活かしつつ、1〜2項目を「⚡ ズラし枠」として別タグに外し、面白い発想を狙います。",
    chaos: "相性ルールを無視した完全ランダム！意外な組み合わせやネタ枠に。",
  };

  const TEMPLATE_HINTS = {
    torso: "マネキンに着せた衣装の前面・背面画像を生成します（キャラなし）。",
    dressup: "既存のキャラ画像を添付すると、特徴を保ったまま衣装だけを着せ替えられます。",
    turnaround: "マネキン着用の三面図（正面・横・背面）を、特徴の一言メモ付きで生成します。",
    contact_sheet: "ロック項目を共通条件として固定し、未ロック項目を内部で6回ガチャ抽選して3×2の衣装案一覧シートにします。",
  };

  const CHANGELOG = [
    {
      version: "v0.8.1",
      date: "2027-01-01",
      items: [
        "トグルボタンの表示名を「おまかせ」から「ガチャ」に変更し、3状態で幅を固定しました。",
        "「なし」モード時の説明文を短縮し、改行されにくくしました。",
        "バージョン番号の隣に「変更履歴」ボタンを追加しました。",
      ],
    },
    {
      version: "v0.8.0",
      date: "2027-01-01",
      items: [
        "アイテム系の右上ボタンを3状態トグル（ガチャ / AI任せ / なし）に変更しました。",
        "アウター・ヘッドウェア・小物のプルダウンから「なし」を分離し、ガチャ抽選で「なし」が出ないようにしました。",
        "「AI任せ」は衣装に合うものを生成するようプロンプトへ明示し、「なし」は生成しない指定＋画像生成AIではネガティブプロンプトへ追加します。",
        "過去データ（履歴・プリセット・JSON）の「なし」指定を自動で新形式へ変換する互換処理を追加しました。",
      ],
    },
    {
      version: "v0.7.4",
      date: "2026-12-29",
      items: [
        "プリセットの上書き・削除確認をカスタム確認モーダルに統一しました。",
      ],
    },
    {
      version: "v0.7.3",
      date: "2026-12-29",
      items: [
        "右下の「お気に入り」ボタンを最新履歴の状態と連動させ、解除トグルに対応しました。",
        "アレンジ度の説明文をモード共通の表現に整理し、未使用CSSを削除しました。",
      ],
    },
    {
      version: "v0.7.2",
      date: "2026-12-29",
      items: [
        "アレンジ度の説明文に「⚡ ズラし枠」の表現を追加しました。",
      ],
    },
    {
      version: "v0.7.1",
      date: "2026-12-29",
      items: [
        "アレンジ度の説明文を「アレンジ度」ボタンのすぐ横へ移動しました。",
      ],
    },
    {
      version: "v0.7.0",
      date: "2026-12-29",
      items: [
        "定型ベースとパーツ構成4項目を1つの「衣装モード」カードに統合しました。",
        "差分行のボタンが2行に折り返される表示崩れを修正しました。",
      ],
    },
    {
      version: "v0.6.2",
      date: "2026-12-29",
      items: [
        "公開対応（OGP・ファビコン・README整備・モバイル表示調整・reduced-motion対応）を実施しました。",
      ],
    },
  ];

  let state = {
    mode: "archetype",
    arrangeLevel: "arrange",
    characterMemo: "",
    bodyType: "any",
    archetype: "maid",
    archetypeVariant: 0,
    genre: "japanese_trad",
    top: "frill_blouse",
    bottom: "pleated_mini",
    outer: "none",
    footwear: "lace_boots",
    material: "silk_satin",
    decoration: "tassel_cord",
    silhouette: "fit_and_flare",
    headwear: "headdress",
    accessory: "folding_fan",
    baseColor: "white",
    colorFamily: "blue_navy",
    colorHarmony: "natural",
    colorTone: "basic",
    artStyle: "any",
    moods: ["cute", "mysterious"],
    sliders: {
      flashiness: 3,
      complexity: 3,
      sexiness: 2,
      practicality: 3,
    },
    _twistSlots: [],
  };

  let locks = {};
  let omitted = {};
  let promptTemplate = "torso";
  let promptTarget = "chat"; // "chat" | "image"
  let includeDescription = false;
  let promptLang = "ja";
  let promptManuallyEdited = false;
  let contactSheetStates = [];
  let activePresetName = "";
  let savedBaseline = "";
  let exportDirHandle = null;
  const STORAGE_KEY_MIGRATED = "costume_gacha_migrated_v2";
  let history = loadStorage(STORAGE_KEY_HIST);
  let presets = loadStorage(STORAGE_KEY_PRESETS);

  // 旧 favorites を履歴側へ favorite: true として1度だけ移行
  function migrateLegacyFavorites() {
    try {
      if (localStorage.getItem(STORAGE_KEY_MIGRATED)) return;
      const legacyFavs = loadStorage(STORAGE_KEY_FAV);
      if (Array.isArray(legacyFavs) && legacyFavs.length > 0) {
        const mapped = legacyFavs.map((f) => ({
          createdAt: f.createdAt || new Date().toLocaleString("ja-JP"),
          title: f.title || makeRecordTitle(f.state),
          presetName: "",
          favorite: true,
          state: f.state,
          locks: f.locks || {},
          omitted: f.omitted || {},
        }));
        history = [...history, ...mapped];
        saveStorage(STORAGE_KEY_HIST, history);
      }
      localStorage.setItem(STORAGE_KEY_MIGRATED, "1");
    } catch {
      // 移行失敗時は無視
    }
  }

  // DOM要素
  const elConcreteGrid = document.getElementById("concreteGrid");
  const elPaletteCard = document.getElementById("paletteCard");
  const elAbstractPanel = document.getElementById("abstractPanel");
  const elPromptOutput = document.getElementById("promptOutput");
  const elSummaryPreview = document.getElementById("summaryPreview");
  const elArrangeHint = document.getElementById("arrangeHint");
  const elTemplateHint = document.getElementById("templateHint");
  const elLangHint = document.getElementById("langHint");
  const elPositiveHeader = document.getElementById("positiveHeader");
  const elBtnCopyPositive = document.getElementById("btnCopyPositive");
  const elNegativeBlock = document.getElementById("negativeBlock");
  const elNegativeOutput = document.getElementById("negativeOutput");
  const elBtnCopyNegative = document.getElementById("btnCopyNegative");
  const elBtnCopyPrompt = document.getElementById("btnCopyPrompt");
  const elBtnSaveFav = document.getElementById("btnSaveFav");
  const elBtnRollAll = document.getElementById("btnRollAll");
  const elBtnRegenPrompt = document.getElementById("btnRegenPrompt");
  const elSavedModal = document.getElementById("savedModal");
  const elSavedList = document.getElementById("savedList");
  const elSavedCountBadge = document.getElementById("savedCountBadge");
  const elConfirmModal = document.getElementById("confirmModal");
  const elConfirmTitle = document.getElementById("confirmModalTitle");
  const elConfirmMessage = document.getElementById("confirmMessage");
  const elBtnConfirmOk = document.getElementById("btnConfirmOk");
  const elBtnConfirmCancel = document.getElementById("btnConfirmCancel");
  const elBtnConfirmClose = document.getElementById("btnConfirmClose");
  const elBtnOpenChangelog = document.getElementById("btnOpenChangelog");
  const elChangelogModal = document.getElementById("changelogModal");
  const elBtnCloseChangelog = document.getElementById("btnCloseChangelog");
  const elChangelogList = document.getElementById("changelogList");
  const elPresetCard = document.getElementById("presetCard");
  const elPresetCurrentLabel = document.getElementById("presetCurrentLabel");
  const elPresetDirtyBadge = document.getElementById("presetDirtyBadge");
  const elBtnTogglePreset = document.getElementById("btnTogglePreset");
  const elPresetBody = document.getElementById("presetBody");
  const elPresetSelect = document.getElementById("presetSelect");
  const elBtnOverwritePreset = document.getElementById("btnOverwritePreset");
  const elBtnDeletePreset = document.getElementById("btnDeletePreset");
  const elPresetNewNameInput = document.getElementById("presetNewNameInput");
  const elBtnSaveNewPreset = document.getElementById("btnSaveNewPreset");
  const elCharacterMemo = document.getElementById("characterMemo");
  const elBtnImportJson = document.getElementById("btnImportJson");
  const elImportJsonInput = document.getElementById("importJsonInput");
  const elToast = document.getElementById("toast");
  const elArtStyleRow = document.getElementById("artStyleRow");
  const elArtStyleSelect = document.getElementById("artStyleSelect");
  const elArtStyleHint = document.getElementById("artStyleHint");
  const elIncludeDescRow = document.getElementById("includeDescRow");
  const elChkIncludeDesc = document.getElementById("chkIncludeDesc");

  function loadStorage(key) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  }

  function saveStorage(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // 容量制限等は無視
    }
  }

  let toastTimer = null;
  function showToast(msg) {
    elToast.textContent = msg;
    elToast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => elToast.classList.remove("show"), 1800);
  }

  function invalidateContactSheet() {
    contactSheetStates = [];
  }

  function regenerateContactSheet() {
    contactSheetStates = ENGINE.generateContactSheetStates(state, locks, omitted, 6);
  }

  function toggleLock(key) {
    locks[key] = !locks[key];
    invalidateContactSheet();
    renderAll(false);
  }

  function getSlotMode(key, map = omitted) {
    return ENGINE.getSlotMode(map, key);
  }

  function isNoneAllowed(key) {
    return ENGINE.NONE_ALLOWED_KEYS.has(key);
  }

  function toggleOmit(key) {
    const cur = getSlotMode(key);
    let next = "ai";
    if (isNoneAllowed(key)) {
      next = cur === "gacha" ? "ai" : cur === "ai" ? "none" : "gacha";
    } else {
      next = cur === "gacha" ? "ai" : "gacha";
    }
    if (next === "gacha") {
      delete omitted[key];
    } else {
      omitted[key] = next;
    }

    // ヘッドウェアを「なし」に切り替えたとき、未ロック＆ガチャ中の小物が頭部用なら自動で引き直す
    let animTargets = false;
    if (
      key === "headwear" &&
      next === "none" &&
      !locks.accessory &&
      getSlotMode("accessory") === "gacha"
    ) {
      const curAcc = ENGINE.findById(DATA.accessories, state.accessory);
      if (curAcc && curAcc.area === "head") {
        state = ENGINE.rerollSingle(state, "accessory", omitted);
        animTargets = ["accessory"];
      }
    }

    invalidateContactSheet();
    promptManuallyEdited = false;
    renderAll(animTargets);
  }

  function setLocked(key, val) {
    locks[key] = Boolean(val);
    invalidateContactSheet();
  }

  function createOmitButton(key) {
    const btn = document.createElement("button");
    btn.type = "button";
    const mode = getSlotMode(key);
    if (mode === "none") {
      btn.className = "icon-btn omit-btn none-on";
      btn.title = "クリックで「ガチャ（通常）」に戻す";
      btn.textContent = "なし";
    } else if (mode === "ai") {
      btn.className = "icon-btn omit-btn omit-on";
      btn.title = isNoneAllowed(key)
        ? "クリックで「なし（生成しない）」に切り替え"
        : "指定なし解除（プロンプトに出力する）";
      btn.textContent = "AI任せ";
    } else {
      btn.className = "icon-btn omit-btn";
      btn.title = isNoneAllowed(key)
        ? "クリックで切り替え：ガチャ → AI任せ → なし"
        : "指定しない（プロンプトから省略してAIに任せる）";
      btn.textContent = "ガチャ";
    }
    btn.addEventListener("click", () => toggleOmit(key));
    return btn;
  }

  function createLockButton(lockKey) {
    const btn = document.createElement("button");
    btn.type = "button";
    const isOmit = getSlotMode(lockKey) !== "gacha";
    btn.className = "icon-btn" + (locks[lockKey] ? " locked-on" : "");
    btn.title = locks[lockKey] ? "ロック解除" : "この項目を固定（ロック）";
    btn.textContent = locks[lockKey] ? "🔒" : "🔓";
    btn.disabled = isOmit;
    btn.addEventListener("click", () => toggleLock(lockKey));
    return btn;
  }

  function createRerollButton(slotKey) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "icon-btn";
    btn.title = "ここだけ引き直す";
    btn.textContent = "↻";
    btn.disabled = slotKey !== "palette" && getSlotMode(slotKey) !== "gacha";
    btn.addEventListener("click", () => {
      state = ENGINE.rerollSingle(state, slotKey, omitted);
      invalidateContactSheet();
      promptManuallyEdited = false;
      const targets =
        slotKey === "palette"
          ? ["baseColor", "colorFamily", "colorHarmony", "colorTone"]
          : [slotKey];
      renderAll(targets);
    });
    return btn;
  }

  function buildSelect(options, selectedValue, onChange) {
    const sel = document.createElement("select");
    sel.className = "slot-select";
    for (const opt of options) {
      const o = document.createElement("option");
      o.value = opt.id;
      o.textContent = opt.label;
      if (opt.id === selectedValue) o.selected = true;
      sel.appendChild(o);
    }
    sel.addEventListener("change", (e) => onChange(e.target.value));
    return sel;
  }

  function buildSlotCard({ key, title, list, wide = false, extraRender = null, className = "slot-card" }) {
    const card = document.createElement("div");
    const slotMode = getSlotMode(key);
    const isOmit = slotMode !== "gacha";
    const isNone = slotMode === "none";
    const isLocked = Boolean(locks[key]) && !isOmit;
    const isTwist = Array.isArray(state._twistSlots) && state._twistSlots.includes(key);
    card.className =
      className +
      (wide ? " wide" : "") +
      (isLocked ? " locked" : "") +
      (isOmit ? " omitted" : "") +
      (isNone ? " is-none" : "");
    card.dataset.slot = key;

    const top = document.createElement("div");
    top.className = "slot-top";

    const titleWrap = document.createElement("div");
    titleWrap.className = "slot-title-wrap";
    const t = document.createElement("span");
    t.className = "slot-title";
    t.textContent = title;
    titleWrap.appendChild(t);
    if (isTwist && state.arrangeLevel === "arrange" && !isOmit) {
      const badge = document.createElement("span");
      badge.className = "twist-badge";
      badge.textContent = "⚡ ズラし枠";
      titleWrap.appendChild(badge);
    }

    const btns = document.createElement("div");
    btns.className = "slot-btns";
    btns.appendChild(createOmitButton(key));
    btns.appendChild(createRerollButton(key));
    btns.appendChild(createLockButton(key));

    top.appendChild(titleWrap);
    top.appendChild(btns);
    card.appendChild(top);

    const sel = buildSelect(list, state[key], (newVal) => {
      state[key] = newVal;
      if (key === "archetype") {
        state.archetypeVariant = 0;
      }
      // ユーザーが手動で選んだら自動でロックして親切にする
      setLocked(key, true);
      promptManuallyEdited = false;
      renderAll(false);
    });
    card.appendChild(sel);

    if (isOmit) {
      const note = document.createElement("p");
      note.className = "omit-note" + (isNone ? " none-note" : "");
      if (isNone) {
        note.textContent = "生成しません（画像AIはネガティブに追加）。";
      } else if (isNoneAllowed(key)) {
        note.textContent = "種類はおまかせで、衣装に合うものを生成。";
      } else {
        note.textContent = "プロンプトに出力せず、AIの判断に任せます。";
      }
      card.appendChild(note);
    }

    if (extraRender) {
      extraRender(card);
    }
    return card;
  }

  function shouldAnimate(animate, key) {
    if (animate === true) return true;
    if (Array.isArray(animate)) return animate.includes(key);
    return false;
  }

  function renderConcreteGrid(animate = false) {
    elConcreteGrid.innerHTML = "";

    const cards = [];

    // キャラ前提
    cards.push(
      buildSlotCard({
        key: "bodyType",
        title: "キャラ前提（任意）",
        list: DATA.bodyTypes,
      })
    );

    // ジャンル
    cards.push(
      buildSlotCard({
        key: "genre",
        title: "ジャンル / 世界観",
        list: DATA.genres,
      })
    );

    // 統合「衣装モード」カード（定型ベース / パーツ構成4項目を1枚に集約）
    const modeCard = document.createElement("div");
    modeCard.className = "slot-card wide outfit-mode-card";

    const modeHeader = document.createElement("div");
    modeHeader.className = "outfit-mode-header";

    const modeLabel = document.createElement("span");
    modeLabel.className = "control-label outfit-mode-label";
    modeLabel.textContent = "衣装モード";

    const modeSeg = document.createElement("div");
    modeSeg.className = "segmented small";
    modeSeg.setAttribute("role", "group");
    modeSeg.setAttribute("aria-label", "衣装モード");

    [
      { id: "archetype", label: "定型ベース" },
      { id: "parts", label: "パーツ構成" },
    ].forEach((opt) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "seg-btn" + (state.mode === opt.id ? " active" : "");
      btn.dataset.mode = opt.id;
      btn.textContent = opt.label;
      btn.addEventListener("click", () => {
        if (state.mode === opt.id) return;
        state.mode = opt.id;
        invalidateContactSheet();
        promptManuallyEdited = false;
        renderAll(false);
      });
      modeSeg.appendChild(btn);
    });

    modeHeader.appendChild(modeLabel);
    modeHeader.appendChild(modeSeg);
    modeCard.appendChild(modeHeader);

    const animTargetSubs = [];
    if (state.mode === "archetype") {
      const arch = ENGINE.findById(DATA.archetypes, state.archetype);
      const archSub = buildSlotCard({
        key: "archetype",
        title: "ベース衣装（定型）",
        list: DATA.archetypes,
        className: "outfit-subcard",
        extraRender: (card) => {
          const note = document.createElement("p");
          note.className = "core-note";
          note.textContent = `守る核：${arch.coreNote}`;
          card.appendChild(note);

          const vRow = document.createElement("div");
          vRow.className = "variant-row";
          const vLabel = document.createElement("span");
          vLabel.className = "variant-label";
          vLabel.textContent = "差分：";
          const vOptions = arch.variants.map((v, idx) => ({ id: String(idx), label: v.label }));
          const vSel = buildSelect(vOptions, String(state.archetypeVariant), (val) => {
            state.archetypeVariant = Number(val);
            setLocked("archetypeVariant", true);
            promptManuallyEdited = false;
            renderAll(false);
          });
          vRow.appendChild(vLabel);
          vRow.appendChild(vSel);
          vRow.appendChild(createOmitButton("archetypeVariant"));
          vRow.appendChild(createLockButton("archetypeVariant"));
          card.appendChild(vRow);
        },
      });
      modeCard.appendChild(archSub);
      animTargetSubs.push(archSub);
    } else {
      const partsGrid = document.createElement("div");
      partsGrid.className = "parts-grid";
      const partDefs = [
        { key: "top", title: "トップス", list: DATA.tops },
        { key: "bottom", title: "ボトムス", list: DATA.bottoms },
        { key: "outer", title: "アウター", list: DATA.outers },
        { key: "footwear", title: "靴・履物", list: DATA.footwear },
      ];
      for (const def of partDefs) {
        const sub = buildSlotCard({
          key: def.key,
          title: def.title,
          list: def.list,
          className: "outfit-subcard",
        });
        partsGrid.appendChild(sub);
        animTargetSubs.push(sub);
      }
      modeCard.appendChild(partsGrid);
    }

    for (const sub of animTargetSubs) {
      const slotKey = sub.dataset.slot;
      if (
        shouldAnimate(animate, slotKey) &&
        !omitted[slotKey] &&
        (Array.isArray(animate) || !sub.classList.contains("locked"))
      ) {
        sub.classList.add("pop-in");
      }
    }

    cards.push(modeCard);

    cards.push(buildSlotCard({ key: "material", title: "メイン素材・質感", list: DATA.materials }));
    cards.push(buildSlotCard({ key: "decoration", title: "装飾・ディテール", list: DATA.decorations }));
    cards.push(buildSlotCard({ key: "silhouette", title: "シルエット・丈感", list: DATA.silhouettes }));
    cards.push(buildSlotCard({ key: "headwear", title: "ヘッドウェア", list: DATA.headwear }));
    cards.push(
      buildSlotCard({
        key: "accessory",
        title: "小物・アクセサリー",
        list: DATA.accessories,
        wide: true,
      })
    );

    for (const c of cards) {
      const slotKey = c.dataset.slot;
      if (
        shouldAnimate(animate, slotKey) &&
        !omitted[slotKey] &&
        (Array.isArray(animate) || !c.classList.contains("locked"))
      ) {
        c.classList.add("pop-in");
      }
      elConcreteGrid.appendChild(c);
    }
  }

  function renderPaletteCard(animate = false) {
    elPaletteCard.innerHTML = "";
    const baseColor = ENGINE.findById(DATA.baseColors, state.baseColor || "white");
    const colorFamily = ENGINE.findById(DATA.colorFamilies, state.colorFamily);

    const head = document.createElement("div");
    head.className = "slot-top";
    const title = document.createElement("span");
    title.className = "slot-title";
    title.textContent = "ベース色 × キーカラー × 配色ルール × カラートーン";
    const headBtns = document.createElement("div");
    headBtns.className = "slot-btns";
    const rerollPal = document.createElement("button");
    rerollPal.type = "button";
    rerollPal.className = "btn-chip";
    rerollPal.style.padding = "4px 10px";
    rerollPal.style.fontSize = "0.75rem";
    rerollPal.textContent = "↻ カラー設計を引き直す";
    rerollPal.addEventListener("click", () => {
      state = ENGINE.rerollSingle(state, "palette", omitted);
      invalidateContactSheet();
      promptManuallyEdited = false;
      renderAll(["baseColor", "colorFamily", "colorHarmony", "colorTone"]);
    });
    headBtns.appendChild(rerollPal);
    head.appendChild(title);
    head.appendChild(headBtns);
    elPaletteCard.appendChild(head);

    const grid = document.createElement("div");
    grid.className = "palette-grid";
    const defs = [
      { key: "baseColor", label: "ベース色（土台）", list: DATA.baseColors, swatch: baseColor.swatch },
      { key: "colorFamily", label: "キーカラー（主役の色）", list: DATA.colorFamilies, swatch: colorFamily.swatch },
      { key: "colorHarmony", label: "配色ルール", list: DATA.colorHarmonies, swatch: null },
      { key: "colorTone", label: "カラートーン", list: DATA.colorTones, swatch: null },
    ];
    for (const d of defs) {
      const item = document.createElement("div");
      const isOmit = Boolean(omitted[d.key]);
      item.className =
        "color-item" +
        (locks[d.key] && !isOmit ? " locked" : "") +
        (isOmit ? " omitted" : "");
      if (shouldAnimate(animate, d.key) && !isOmit && (Array.isArray(animate) || !locks[d.key])) {
        item.classList.add("pop-in");
      }

      const top = document.createElement("div");
      top.className = "slot-top";
      const lbl = document.createElement("span");
      lbl.className = "slot-title";
      lbl.textContent = d.label;
      const btns = document.createElement("div");
      btns.className = "slot-btns";
      btns.appendChild(createOmitButton(d.key));
      btns.appendChild(createRerollButton(d.key));
      btns.appendChild(createLockButton(d.key));
      top.appendChild(lbl);
      top.appendChild(btns);

      const chipRow = document.createElement("div");
      chipRow.className = "color-chip-row";
      if (d.swatch) {
        const dot = document.createElement("span");
        dot.className = "color-dot";
        dot.style.background = d.swatch;
        chipRow.appendChild(dot);
      }
      const sel = buildSelect(d.list, state[d.key], (val) => {
        state[d.key] = val;
        setLocked(d.key, true);
        promptManuallyEdited = false;
        renderAll(false);
      });
      chipRow.appendChild(sel);

      item.appendChild(top);
      item.appendChild(chipRow);

      if (isOmit) {
        const note = document.createElement("p");
        note.className = "omit-note";
        note.textContent = "プロンプトから省略（AI任せ）";
        item.appendChild(note);
      }

      grid.appendChild(item);
    }
    elPaletteCard.appendChild(grid);
  }

  function renderAbstractPanel(animate = false) {
    elAbstractPanel.innerHTML = "";

    // スライダー4軸
    const sliderGrid = document.createElement("div");
    sliderGrid.className = "slider-grid";
    for (const s of DATA.sliders) {
      const lockKey = `slider_${s.id}`;
      const isOmit = Boolean(omitted[lockKey]);
      const card = document.createElement("div");
      card.className =
        "slider-card" +
        (locks[lockKey] && !isOmit ? " locked" : "") +
        (isOmit ? " omitted" : "");
      if (shouldAnimate(animate, lockKey) && !isOmit && (Array.isArray(animate) || !locks[lockKey])) {
        card.classList.add("pop-in");
      }

      const head = document.createElement("div");
      head.className = "slider-head";
      const nameWrap = document.createElement("div");
      nameWrap.style.display = "flex";
      nameWrap.style.alignItems = "center";
      nameWrap.style.gap = "6px";
      const name = document.createElement("span");
      name.className = "slider-name";
      name.textContent = s.label;
      const badge = document.createElement("span");
      badge.className = "slider-value-badge";
      badge.textContent = isOmit ? "AI任せ" : `${state.sliders[s.id]}/5`;
      nameWrap.appendChild(name);
      nameWrap.appendChild(badge);

      const btns = document.createElement("div");
      btns.className = "slot-btns";
      btns.appendChild(createOmitButton(lockKey));
      btns.appendChild(createRerollButton(lockKey));
      btns.appendChild(createLockButton(lockKey));
      head.appendChild(nameWrap);
      head.appendChild(btns);

      const range = document.createElement("input");
      range.type = "range";
      range.min = "1";
      range.max = "5";
      range.step = "1";
      range.value = String(state.sliders[s.id]);
      range.className = "range-input";
      range.addEventListener("input", (e) => {
        state.sliders[s.id] = Number(e.target.value);
        badge.textContent = `${state.sliders[s.id]}/5`;
        setLocked(lockKey, true);
        promptManuallyEdited = false;
        renderPromptOnly();
      });
      range.addEventListener("change", () => renderAbstractPanel());

      const labels = document.createElement("div");
      labels.className = "slider-labels";
      const lowSpan = document.createElement("span");
      lowSpan.textContent = s.lowLabel;
      const highSpan = document.createElement("span");
      highSpan.textContent = s.highLabel;
      labels.appendChild(lowSpan);
      labels.appendChild(highSpan);

      card.appendChild(head);
      card.appendChild(range);
      card.appendChild(labels);
      sliderGrid.appendChild(card);
    }
    elAbstractPanel.appendChild(sliderGrid);

    // ムードチップ
    const moodBlock = document.createElement("div");
    const moodOmit = Boolean(omitted.moods);
    moodBlock.className =
      "mood-block" +
      (locks.moods && !moodOmit ? " locked" : "") +
      (moodOmit ? " omitted" : "");
    if (shouldAnimate(animate, "moods") && !moodOmit && (Array.isArray(animate) || !locks.moods)) {
      moodBlock.classList.add("pop-in");
    }
    const moodHead = document.createElement("div");
    moodHead.className = "slot-top";
    const moodTitle = document.createElement("span");
    moodTitle.className = "slider-name";
    moodTitle.textContent = "全体の雰囲気・ムード（複数選択OK）";
    const moodBtns = document.createElement("div");
    moodBtns.className = "slot-btns";
    moodBtns.appendChild(createOmitButton("moods"));
    moodBtns.appendChild(createRerollButton("moods"));
    moodBtns.appendChild(createLockButton("moods"));
    moodHead.appendChild(moodTitle);
    moodHead.appendChild(moodBtns);

    const chips = document.createElement("div");
    chips.className = "mood-chips";
    for (const m of DATA.moods) {
      const btn = document.createElement("button");
      btn.type = "button";
      const active = state.moods.includes(m.id);
      btn.className = "mood-chip" + (active ? " active" : "");
      btn.textContent = m.label;
      btn.addEventListener("click", () => {
        if (state.moods.includes(m.id)) {
          state.moods = state.moods.filter((id) => id !== m.id);
        } else {
          state.moods = [...state.moods, m.id];
        }
        setLocked("moods", true);
        promptManuallyEdited = false;
        renderAbstractPanel();
        renderPromptOnly();
      });
      chips.appendChild(btn);
    }
    moodBlock.appendChild(moodHead);
    moodBlock.appendChild(chips);
    elAbstractPanel.appendChild(moodBlock);
  }

  function renderSummary() {
    elSummaryPreview.innerHTML = "";
    const tags = [];
    if (promptTemplate === "contact_sheet") {
      tags.push("3×2・6案自動抽選");
      const lockCount = Object.values(locks).filter(Boolean).length;
      if (lockCount > 0) tags.push(`共通固定 ${lockCount}項目`);
    }
    if (!omitted.genre && (promptTemplate !== "contact_sheet" || locks.genre)) {
      tags.push(ENGINE.findById(DATA.genres, state.genre).label);
    }
    if (promptTemplate !== "contact_sheet") {
      if (state.mode === "archetype") {
        if (!omitted.archetype) tags.push(ENGINE.findById(DATA.archetypes, state.archetype).label);
      } else {
        const topLbl = omitted.top ? null : ENGINE.findById(DATA.tops, state.top).label;
        const botLbl = omitted.bottom ? null : ENGINE.findById(DATA.bottoms, state.bottom).label;
        if (topLbl && botLbl) tags.push(`${topLbl} × ${botLbl}`);
        else if (topLbl) tags.push(topLbl);
        else if (botLbl) tags.push(botLbl);
      }
      if (!omitted.material) tags.push(ENGINE.findById(DATA.materials, state.material).label);
    } else {
      if (state.mode === "archetype" && locks.archetype && !omitted.archetype) {
        tags.push(ENGINE.findById(DATA.archetypes, state.archetype).label);
      }
      if (locks.baseColor && !omitted.baseColor) {
        tags.push(`土台:${ENGINE.findById(DATA.baseColors, state.baseColor || "white").label}`);
      }
      if (locks.colorFamily && !omitted.colorFamily) {
        tags.push(`主役:${ENGINE.findById(DATA.colorFamilies, state.colorFamily).label}`);
      }
    }
    if (tags.length === 0) tags.push("AIおまかせ中心");

    tags.forEach((text) => {
      const span = document.createElement("span");
      span.className = "summary-tag";
      span.textContent = text;
      elSummaryPreview.appendChild(span);
    });
  }

  function renderArtStyleControl() {
    if (elArtStyleSelect.options.length === 0) {
      for (const st of DATA.artStyles) {
        const o = document.createElement("option");
        o.value = st.id;
        o.textContent = st.label;
        elArtStyleSelect.appendChild(o);
      }
    }
    elArtStyleSelect.value = state.artStyle || "any";

    const isDressup = promptTemplate === "dressup";
    elArtStyleSelect.disabled = isDressup;
    elArtStyleRow.classList.toggle("disabled", isDressup);
    if (isDressup) {
      elArtStyleHint.textContent = "着せ替え時は元画像に合わせるため省略します";
      elArtStyleHint.classList.remove("hidden");
    } else {
      elArtStyleHint.classList.add("hidden");
    }

    elIncludeDescRow.classList.toggle("hidden", promptTarget === "image");
    elChkIncludeDesc.checked = includeDescription;
  }

  function renderPromptOnly() {
    renderArtStyleControl();
    renderSummary();
    const isImageTarget = promptTarget === "image";
    elLangHint.classList.toggle("hidden", promptLang !== "en");
    elPositiveHeader.classList.toggle("hidden", !isImageTarget);
    elNegativeBlock.classList.toggle("hidden", !isImageTarget);
    elBtnCopyPrompt.textContent = isImageTarget ? "📋 両方まとめてコピー" : "📋 プロンプトをコピー";
    elBtnRegenPrompt.textContent =
      promptTemplate === "contact_sheet"
        ? "↻ 6案を引き直す"
        : "↻ 現在の設定で文面をリセット";
    if (!promptManuallyEdited) {
      if (promptTemplate === "contact_sheet" && contactSheetStates.length === 0) {
        regenerateContactSheet();
      }
      const opts = {
        includeDescription,
        locks,
        contactSheetStates: promptTemplate === "contact_sheet" ? contactSheetStates : null,
      };
      if (promptTarget === "image") {
        elPromptOutput.value = ENGINE.generateImagePrompt(state, promptTemplate, promptLang, omitted, opts);
        elNegativeOutput.value = ENGINE.generateNegativePrompt(state, promptTemplate, promptLang, omitted);
      } else {
        elPromptOutput.value = ENGINE.generatePrompt(state, promptTemplate, promptLang, omitted, opts);
      }
    }
  }

  function syncSegmentedButtons() {
    document.querySelectorAll("[data-mode]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.mode === state.mode);
    });
    document.querySelectorAll("[data-arrange]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.arrange === state.arrangeLevel);
    });
    document.querySelectorAll("[data-template]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.template === promptTemplate);
    });
    document.querySelectorAll("[data-target]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.target === promptTarget);
    });
    document.querySelectorAll("[data-lang]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.lang === promptLang);
    });
    elArrangeHint.textContent = ARRANGE_HINTS[state.arrangeLevel];
    elTemplateHint.textContent =
      promptTarget === "image"
        ? "画像生成専用AI向けのタグ形式（ポジティブ＋ネガティブ）で出力します。"
        : TEMPLATE_HINTS[promptTemplate] || "";
  }

  function serializeConfigForDiff() {
    const cleanState = structuredClone(state);
    delete cleanState._twistSlots;
    return JSON.stringify({ state: cleanState, locks, omitted });
  }

  function isPresetDirty() {
    if (!activePresetName || !savedBaseline) return false;
    return serializeConfigForDiff() !== savedBaseline;
  }

  function renderPresetUI() {
    if (elCharacterMemo && elCharacterMemo.value !== (state.characterMemo || "")) {
      elCharacterMemo.value = state.characterMemo || "";
    }
    elPresetCurrentLabel.textContent = activePresetName ? `📁 ${activePresetName}` : "📁 フリー";
    const dirty = isPresetDirty();
    elPresetDirtyBadge.classList.toggle("hidden", !dirty);
    elBtnOverwritePreset.disabled = !activePresetName;
    elBtnDeletePreset.disabled = !activePresetName;

    elPresetSelect.innerHTML = "";
    const freeOpt = document.createElement("option");
    freeOpt.value = "";
    freeOpt.textContent = "フリー（プリセットなし）";
    elPresetSelect.appendChild(freeOpt);
    for (const p of presets) {
      const name = p.title || "";
      if (!name) continue;
      const o = document.createElement("option");
      o.value = name;
      o.textContent = name;
      if (name === activePresetName) o.selected = true;
      elPresetSelect.appendChild(o);
    }
    elPresetSelect.value = activePresetName;
  }

  function findMatchingTopHistory() {
    const curSig = serializeConfigForDiff();
    const top = history[0];
    if (!top) return null;
    const topClean = structuredClone(top.state);
    delete topClean._twistSlots;
    const topSig = JSON.stringify({
      state: topClean,
      locks: top.locks || {},
      omitted: top.omitted || {},
    });
    return topSig === curSig ? top : null;
  }

  function updateFavButtonState() {
    if (!elBtnSaveFav) return;
    const matched = findMatchingTopHistory();
    const isFav = Boolean(matched && matched.favorite);
    elBtnSaveFav.classList.toggle("fav-active", isFav);
    elBtnSaveFav.textContent = isFav ? "★ お気に入り済み" : "☆ お気に入り";
    elBtnSaveFav.title = isFav ? "クリックでお気に入り解除" : "お気に入りに保存";
  }

  function updateSavedCount() {
    elSavedCountBadge.textContent = String(history.length);
    updateFavButtonState();
  }

  function renderAll(animate = false) {
    syncSegmentedButtons();
    renderPresetUI();
    renderConcreteGrid(animate);
    renderPaletteCard(animate);
    renderAbstractPanel(animate);
    renderPromptOnly();
    updateSavedCount();
  }

  function makeRecordTitle(s) {
    const genre = ENGINE.findById(DATA.genres, s.genre).label;
    if (s.mode === "archetype") {
      return `${genre} × ${ENGINE.findById(DATA.archetypes, s.archetype).label}`;
    }
    return `${genre} × ${ENGINE.findById(DATA.tops, s.top).label}`;
  }

  function snapshotState(customTitle = null, opts = {}) {
    const copy = structuredClone(state);
    return {
      createdAt: new Date().toLocaleString("ja-JP"),
      title: customTitle || makeRecordTitle(copy),
      presetName: typeof opts.presetName === "string" ? opts.presetName : activePresetName,
      favorite: Boolean(opts.favorite),
      state: copy,
      locks: structuredClone(locks),
      omitted: structuredClone(omitted),
    };
  }

  function pruneHistory() {
    // 非お気に入りの履歴のみ最新20件まで残し、★お気に入りは順序を変えずに残す
    let nonFavCount = 0;
    const kept = [];
    for (const item of history) {
      if (item.favorite) {
        kept.push(item);
      } else if (nonFavCount < 20) {
        kept.push(item);
        nonFavCount += 1;
      }
    }
    history = kept;
  }

  function applySavedRecord(item, options = {}) {
    state = structuredClone(item.state);
    if (!state.baseColor) state.baseColor = "white";
    if (typeof state.characterMemo !== "string") state.characterMemo = "";
    locks = item.locks ? structuredClone(item.locks) : {};
    omitted = item.omitted ? structuredClone(item.omitted) : {};
    // 旧データの id: "none" を新「なし」モードへ自動変換（後方互換）
    for (const [key, list] of [
      ["outer", DATA.outers],
      ["headwear", DATA.headwear],
      ["accessory", DATA.accessories],
    ]) {
      if (state[key] === "none") {
        state[key] = list[0].id;
        if (getSlotMode(key) === "gacha") {
          omitted[key] = "none";
        }
      }
    }
    if (options.isPresetLoad) {
      activePresetName = item.title || "";
      savedBaseline = serializeConfigForDiff();
    } else if (options.closeModal !== false) {
      elSavedModal.classList.add("hidden");
    }
    invalidateContactSheet();
    promptManuallyEdited = false;
    renderAll(true);
  }

  function pushHistory(opts = {}) {
    const rec = snapshotState(null, opts);
    history.unshift(rec);
    pruneHistory();
    saveStorage(STORAGE_KEY_HIST, history);
    updateSavedCount();
    return rec;
  }

  function sanitizeFilename(name) {
    return String(name || "costume")
      .replace(/[\\/:*?"<>|]/g, "_")
      .replace(/\s+/g, "_")
      .slice(0, 60);
  }

  function makeExportBaseName(item) {
    const now = new Date();
    const pad = (n) => String(n).padStart(2, "0");
    const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
    const pLabel = item.presetName ? item.presetName : "free";
    return sanitizeFilename(`${stamp}_${pLabel}_${item.title}`);
  }

  function triggerDownload(filename, content, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function exportHistoryItem(item) {
    const isImgTarget = promptTarget === "image";
    const expTemplate = promptTemplate;
    const positiveText = isImgTarget
      ? ENGINE.generateImagePrompt(item.state, expTemplate, promptLang, item.omitted || {}, { locks: item.locks || {} })
      : ENGINE.generatePrompt(item.state, expTemplate, promptLang, item.omitted || {}, { includeDescription, locks: item.locks || {} });
    const negativeText = isImgTarget
      ? ENGINE.generateNegativePrompt(item.state, expTemplate, promptLang, item.omitted || {})
      : "";
    const promptText = isImgTarget
      ? `[Positive]\n${positiveText}\n\n[Negative]\n${negativeText}`
      : positiveText;
    const base = makeExportBaseName(item);
    const jsonName = `${base}.json`;
    const txtName = `${base}.txt`;
    const jsonContent = JSON.stringify(
      {
        version: "0.8.1",
        exportedAt: new Date().toISOString(),
        presetName: item.presetName || "",
        title: item.title,
        favorite: Boolean(item.favorite),
        state: item.state,
        locks: item.locks || {},
        omitted: item.omitted || {},
        prompt: promptText,
      },
      null,
      2
    );

    if (typeof window.showDirectoryPicker === "function") {
      try {
        if (!exportDirHandle) {
          exportDirHandle = await window.showDirectoryPicker({ mode: "readwrite" });
        }
        const writeFile = async (fileName, text) => {
          const fh = await exportDirHandle.getFileHandle(fileName, { create: true });
          const writable = await fh.createWritable();
          await writable.write(text);
          await writable.close();
        };
        await writeFile(jsonName, jsonContent);
        await writeFile(txtName, promptText);
        showToast(`📤 フォルダに ${jsonName} と .txt を保存しました`);
        return;
      } catch (err) {
        if (err && err.name === "AbortError") return;
        exportDirHandle = null;
      }
    }

    // 非対応ブラウザは通常のダウンロードにフォールバック
    triggerDownload(jsonName, jsonContent, "application/json");
    setTimeout(() => triggerDownload(txtName, promptText, "text/plain;charset=utf-8"), 150);
    showToast(`📤 ${jsonName} と .txt をダウンロードしました`);
  }

  let gachaTimers = [];

  function clearGachaTimers() {
    for (const id of gachaTimers) clearTimeout(id);
    gachaTimers = [];
  }

  function applySlotVisualUpdate(el, slotKey) {
    if (!el) return;
    if (slotKey === "archetype") {
      const sel = el.querySelector(".slot-select");
      if (sel) sel.value = state.archetype;
      const arch = ENGINE.findById(DATA.archetypes, state.archetype);
      const note = el.querySelector(".core-note");
      if (note && arch) note.textContent = `守る核：${arch.coreNote}`;
      const vRowSel = el.querySelector(".variant-row .slot-select");
      if (vRowSel && arch) {
        vRowSel.innerHTML = "";
        arch.variants.forEach((v, idx) => {
          const o = document.createElement("option");
          o.value = String(idx);
          o.textContent = v.label;
          if (idx === state.archetypeVariant) o.selected = true;
          vRowSel.appendChild(o);
        });
      }
      return;
    }
    if (slotKey === "baseColor" || slotKey === "colorFamily" || slotKey === "colorHarmony" || slotKey === "colorTone") {
      const sel = el.querySelector(".slot-select");
      if (sel) sel.value = state[slotKey];
      const dot = el.querySelector(".color-dot");
      if (dot && slotKey === "baseColor") {
        dot.style.background = ENGINE.findById(DATA.baseColors, state.baseColor || "white").swatch;
      } else if (dot && slotKey === "colorFamily") {
        dot.style.background = ENGINE.findById(DATA.colorFamilies, state.colorFamily).swatch;
      }
      return;
    }
    if (slotKey && slotKey.startsWith("slider_")) {
      const sid = slotKey.replace("slider_", "");
      const range = el.querySelector(".range-input");
      const badge = el.querySelector(".slider-value-badge");
      if (range) range.value = String(state.sliders[sid]);
      if (badge) badge.textContent = `${state.sliders[sid]}/5`;
      return;
    }
    if (slotKey === "moods") {
      el.querySelectorAll(".mood-chip").forEach((chip) => {
        const label = chip.textContent;
        const mood = DATA.moods.find((m) => m.label === label);
        if (mood) chip.classList.toggle("active", state.moods.includes(mood.id));
      });
      return;
    }
    const sel = el.querySelector(".slot-select");
    if (sel && slotKey && state[slotKey] !== undefined) {
      sel.value = state[slotKey];
    }
  }

  function rollAll() {
    clearGachaTimers();
    elBtnRollAll.classList.remove("rolling");
    void elBtnRollAll.offsetWidth;
    elBtnRollAll.classList.add("rolling");

    const promptCard = document.querySelector(".prompt-card");
    if (promptCard) promptCard.classList.remove("prompt-pop");

    if (elBrandCapsule) {
      clearTimeout(capsuleTimer);
      elBrandCapsule.classList.remove("open");
      elBrandCapsule.classList.add("shaking");
    }

    // 先に新しい状態を確定＆履歴保存（連打してもデータ整合性が崩れない）
    state = ENGINE.rollCostume(state, locks, { omitted });
    invalidateContactSheet();
    promptManuallyEdited = false;
    pushHistory();
    syncSegmentedButtons();
    renderPresetUI();

    // ロック・省略されていない対象スロットを上から順番に収集
    const targets = [];
    elConcreteGrid
      .querySelectorAll(".slot-card:not(.outfit-mode-card):not(.locked):not(.omitted), .outfit-subcard:not(.locked):not(.omitted)")
      .forEach((el) => {
        targets.push({ el, key: el.dataset.slot });
      });
    const colorKeys = ["baseColor", "colorFamily", "colorHarmony", "colorTone"];
    elPaletteCard.querySelectorAll(".color-item").forEach((el, idx) => {
      if (!el.classList.contains("locked") && !el.classList.contains("omitted")) {
        targets.push({ el, key: colorKeys[idx] });
      }
    });
    elAbstractPanel.querySelectorAll(".slider-card").forEach((el, idx) => {
      const s = DATA.sliders[idx];
      if (s && !el.classList.contains("locked") && !el.classList.contains("omitted")) {
        targets.push({ el, key: `slider_${s.id}` });
      }
    });
    const moodBlock = elAbstractPanel.querySelector(".mood-block");
    if (moodBlock && !moodBlock.classList.contains("locked") && !moodBlock.classList.contains("omitted")) {
      targets.push({ el: moodBlock, key: "moods" });
    }

    const step = targets.length > 0 ? Math.min(115, Math.floor(1050 / targets.length)) : 0;
    let lastScrolledY = -1;

    targets.forEach((target, idx) => {
      const t = setTimeout(() => {
        target.el.classList.remove("slot-shake");
        void target.el.offsetWidth;
        target.el.classList.add("slot-shake");
        applySlotVisualUpdate(target.el, target.key);
        const rect = target.el.getBoundingClientRect();
        const absTop = rect.top + window.scrollY;
        const centerDiff = Math.abs((rect.top + rect.height / 2) - window.innerHeight / 2);
        // 同じ行の要素で二重スクロールせず、画面中央から離れたら早めに中央寄せ
        if (Math.abs(absTop - lastScrolledY) > 40 && centerDiff > window.innerHeight * 0.22) {
          lastScrolledY = absTop;
          const desiredTop = Math.max(0, absTop - (window.innerHeight - rect.height) / 2);
          window.scrollTo({ top: desiredTop, behavior: "auto" });
        }
      }, idx * step);
      gachaTimers.push(t);
    });

    const finishDelay = targets.length > 0 ? (targets.length - 1) * step + 260 : 200;
    const finishTimer = setTimeout(() => {
      renderAll(false);
      const triggerFinale = () => {
        if (elBrandCapsule) {
          elBrandCapsule.classList.remove("shaking");
          popBrandCapsule();
        }
        if (promptCard) {
          promptCard.classList.remove("prompt-pop");
          void promptCard.offsetWidth;
          promptCard.classList.add("prompt-pop");
        }
        showToast("ガチャを回しました！");
      };

      if (window.scrollY <= 8) {
        triggerFinale();
        return;
      }

      window.scrollTo({ top: 0, behavior: "smooth" });
      let finaleDone = false;
      const runOnce = () => {
        if (finaleDone) return;
        finaleDone = true;
        triggerFinale();
      };
      const pollTop = () => {
        if (finaleDone) return;
        if (window.scrollY <= 8) {
          runOnce();
        } else {
          const t = setTimeout(pollTop, 30);
          gachaTimers.push(t);
        }
      };
      const safetyTimer = setTimeout(runOnce, 650);
      gachaTimers.push(safetyTimer);
      pollTop();
    }, finishDelay);
    gachaTimers.push(finishTimer);
  }

  function openHistoryModal() {
    elSavedModal.classList.remove("hidden");
    renderSavedModal();
  }

  function renderSavedModal() {
    elSavedList.innerHTML = "";

    if (history.length === 0) {
      const empty = document.createElement("div");
      empty.className = "empty-state";
      empty.textContent = "まだ履歴がありません。ガチャを回すとここに自動記録されます。";
      elSavedList.appendChild(empty);
      return;
    }

    for (const item of history) {
      const row = document.createElement("div");
      row.className = "saved-item";

      const info = document.createElement("div");
      info.className = "saved-info";
      const fam = ENGINE.findById(DATA.colorFamilies, item.state.colorFamily);
      const harm = ENGINE.findById(DATA.colorHarmonies, item.state.colorHarmony);
      const lockCount = item.locks ? Object.values(item.locks).filter(Boolean).length : 0;
      const omitCount = item.omitted ? Object.values(item.omitted).filter(Boolean).length : 0;
      const flagsText =
        lockCount || omitCount ? ` / 🔒${lockCount}・AI任せ${omitCount}` : "";
      const pName = item.presetName ? item.presetName : "フリー";

      const topMetaEl = document.createElement("div");
      topMetaEl.className = "saved-top-meta";

      const pBadge = document.createElement("span");
      pBadge.className = "preset-tag-pill" + (item.presetName ? "" : " free");
      pBadge.textContent = pName;
      pBadge.title = pName;
      topMetaEl.appendChild(pBadge);

      const dot = document.createElement("span");
      dot.className = "saved-dot";
      dot.style.background = fam.swatch;
      topMetaEl.appendChild(dot);

      const attrText = document.createElement("span");
      attrText.className = "saved-attrs";
      attrText.textContent = `/ ${item.state.mode === "archetype" ? "定型ベース" : "パーツ構成"} / ${harm.label}${flagsText}`;
      topMetaEl.appendChild(attrText);

      const titleEl = document.createElement("div");
      titleEl.className = "saved-title";
      titleEl.textContent = item.title;

      const dateEl = document.createElement("div");
      dateEl.className = "saved-meta";
      dateEl.textContent = item.createdAt;

      info.appendChild(topMetaEl);
      info.appendChild(titleEl);
      info.appendChild(dateEl);

      const actions = document.createElement("div");
      actions.className = "saved-actions";

      const starBtn = document.createElement("button");
      starBtn.type = "button";
      starBtn.className = "btn-star" + (item.favorite ? " fav-on" : "");
      starBtn.title = item.favorite ? "お気に入り解除（通常の20件制限に戻ります）" : "お気に入り登録（履歴から消えなくなります）";
      starBtn.textContent = item.favorite ? "★" : "☆";
      starBtn.addEventListener("click", () => {
        item.favorite = !item.favorite;
        pruneHistory();
        saveStorage(STORAGE_KEY_HIST, history);
        updateSavedCount();
        renderSavedModal();
        showToast(item.favorite ? "★ お気に入りにしました（消えません）" : "お気に入りを解除しました");
      });
      actions.appendChild(starBtn);

      const exportBtn = document.createElement("button");
      exportBtn.type = "button";
      exportBtn.className = "btn-chip";
      exportBtn.style.padding = "5px 10px";
      exportBtn.textContent = "エクスポート";
      exportBtn.title = "JSONとプロンプト(.txt)をフォルダに保存";
      exportBtn.addEventListener("click", () => exportHistoryItem(item));
      actions.appendChild(exportBtn);

      const loadBtn = document.createElement("button");
      loadBtn.type = "button";
      loadBtn.className = "btn-chip";
      loadBtn.style.padding = "5px 11px";
      loadBtn.textContent = "読み込む";
      loadBtn.addEventListener("click", () => {
        applySavedRecord(item);
        showToast("衣装と設定を読み込みました");
      });
      actions.appendChild(loadBtn);

      row.appendChild(info);
      row.appendChild(actions);
      elSavedList.appendChild(row);
    }
  }

  // 左上ガチャカプセルの遊び心（クリックでパカッと開いて数秒後に戻る）
  const elBrandCapsule = document.getElementById("brandCapsule");
  let capsuleTimer = null;
  function popBrandCapsule() {
    if (!elBrandCapsule) return;
    elBrandCapsule.classList.add("open");
    clearTimeout(capsuleTimer);
    capsuleTimer = setTimeout(() => {
      elBrandCapsule.classList.remove("open");
    }, 2200);
  }
  if (elBrandCapsule) {
    elBrandCapsule.addEventListener("click", popBrandCapsule);
    elBrandCapsule.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        popBrandCapsule();
      }
    });
  }

  // イベント紐付け
  elBtnRollAll.addEventListener("click", rollAll);

  document.querySelectorAll("[data-arrange]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.arrangeLevel = btn.dataset.arrange;
      invalidateContactSheet();
      promptManuallyEdited = false;
      renderAll(false);
    });
  });

  document.querySelectorAll("[data-template]").forEach((btn) => {
    btn.addEventListener("click", () => {
      promptTemplate = btn.dataset.template;
      promptManuallyEdited = false;
      syncSegmentedButtons();
      renderPromptOnly();
    });
  });

  document.querySelectorAll("[data-target]").forEach((btn) => {
    btn.addEventListener("click", () => {
      promptTarget = btn.dataset.target;
      promptManuallyEdited = false;
      syncSegmentedButtons();
      renderPromptOnly();
    });
  });

  document.querySelectorAll("[data-lang]").forEach((btn) => {
    btn.addEventListener("click", () => {
      promptLang = btn.dataset.lang;
      promptManuallyEdited = false;
      syncSegmentedButtons();
      renderPromptOnly();
    });
  });

  async function copyTextWithToast(text, successMsg) {
    try {
      await navigator.clipboard.writeText(text);
      showToast(successMsg);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
      showToast(successMsg);
    }
  }

  elBtnCopyPositive.addEventListener("click", () => {
    copyTextWithToast(elPromptOutput.value, "📋 ポジティブプロンプトをコピーしました");
  });

  elBtnCopyNegative.addEventListener("click", () => {
    copyTextWithToast(elNegativeOutput.value, "📋 ネガティブプロンプトをコピーしました");
  });

  elArtStyleSelect.addEventListener("change", (e) => {
    state.artStyle = e.target.value;
    promptManuallyEdited = false;
    renderPromptOnly();
  });

  elChkIncludeDesc.addEventListener("change", (e) => {
    includeDescription = e.target.checked;
    promptManuallyEdited = false;
    renderPromptOnly();
  });

  elPromptOutput.addEventListener("input", () => {
    promptManuallyEdited = true;
  });

  elBtnRegenPrompt.addEventListener("click", () => {
    promptManuallyEdited = false;
    if (promptTemplate === "contact_sheet") {
      regenerateContactSheet();
      renderPromptOnly();
      showToast("コンタクトシートの6案を引き直しました！");
    } else {
      renderPromptOnly();
      showToast("プロンプトを再生成しました");
    }
  });

  elBtnCopyPrompt.addEventListener("click", () => {
    if (promptTarget === "image") {
      const combined = `[Positive]\n${elPromptOutput.value}\n\n[Negative]\n${elNegativeOutput.value}`;
      copyTextWithToast(combined, "📋 ポジティブ＆ネガティブをコピーしました");
    } else {
      copyTextWithToast(elPromptOutput.value, "📋 プロンプトをコピーしました！生成AIへ貼り付けてね");
    }
  });

  elBtnSaveFav.addEventListener("click", () => {
    const matched = findMatchingTopHistory();
    if (matched) {
      matched.favorite = !matched.favorite;
      pruneHistory();
      saveStorage(STORAGE_KEY_HIST, history);
      updateSavedCount();
      showToast(
        matched.favorite
          ? "★ 最新の履歴をお気に入りにしました！"
          : "☆ お気に入りを解除しました"
      );
      return;
    }
    pushHistory({ favorite: true });
    showToast("★ お気に入りとして履歴に保存しました！");
  });

  document.getElementById("btnUnlockAll").addEventListener("click", () => {
    locks = {};
    invalidateContactSheet();
    renderAll(false);
    showToast("🔓 すべてのロックを解除しました");
  });

  document.getElementById("btnOpenSaved").addEventListener("click", openHistoryModal);

  document.getElementById("btnCloseSaved").addEventListener("click", () => {
    elSavedModal.classList.add("hidden");
  });

  elSavedModal.addEventListener("click", (e) => {
    if (e.target === elSavedModal) elSavedModal.classList.add("hidden");
  });

  // プリセットカード開閉
  elBtnTogglePreset.addEventListener("click", () => {
    const isCollapsed = elPresetCard.classList.toggle("collapsed");
    elPresetBody.classList.toggle("hidden", isCollapsed);
    elBtnTogglePreset.setAttribute("aria-expanded", String(!isCollapsed));
    elBtnTogglePreset.textContent = isCollapsed ? "▼ 開く" : "▲ 閉じる";
  });

  // プリセット切替
  elPresetSelect.addEventListener("change", (e) => {
    const nextName = e.target.value;
    if (!nextName) {
      activePresetName = "";
      savedBaseline = "";
      renderPresetUI();
      showToast("フリー（プリセットなし）に切り替えました");
      return;
    }
    const found = presets.find((p) => p.title === nextName);
    if (!found) return;
    applySavedRecord(found, { isPresetLoad: true, closeModal: false });
    showToast(`プリセット「${nextName}」を読み込みました`);
  });

  // カスタム確認モーダル（confirm()の代替）
  let confirmResolver = null;

  function closeConfirmModal(result) {
    if (!elConfirmModal) return;
    elConfirmModal.classList.add("hidden");
    const resolve = confirmResolver;
    confirmResolver = null;
    if (resolve) resolve(Boolean(result));
  }

  function showConfirm({ title = "確認", message = "", okLabel = "OK", danger = false }) {
    if (!elConfirmModal) return Promise.resolve(false);
    if (confirmResolver) closeConfirmModal(false);
    elConfirmTitle.textContent = title;
    elConfirmMessage.textContent = message;
    elBtnConfirmOk.textContent = okLabel;
    elBtnConfirmOk.classList.toggle("danger", Boolean(danger));
    elConfirmModal.classList.remove("hidden");
    elBtnConfirmCancel.focus();
    return new Promise((resolve) => {
      confirmResolver = resolve;
    });
  }

  if (elConfirmModal) {
    elBtnConfirmOk.addEventListener("click", () => closeConfirmModal(true));
    elBtnConfirmCancel.addEventListener("click", () => closeConfirmModal(false));
    elBtnConfirmClose.addEventListener("click", () => closeConfirmModal(false));
    elConfirmModal.addEventListener("click", (e) => {
      if (e.target === elConfirmModal) closeConfirmModal(false);
    });
    document.addEventListener("keydown", (e) => {
      if (elConfirmModal.classList.contains("hidden")) return;
      if (e.key === "Escape") {
        e.preventDefault();
        closeConfirmModal(false);
      }
    });
  }

  // 新規保存（内部IDなし・名前ベース）
  elBtnSaveNewPreset.addEventListener("click", async () => {
    const name = elPresetNewNameInput.value.trim();
    if (!name) {
      showToast("プリセット名を入力してください");
      elPresetNewNameInput.focus();
      return;
    }
    const existsIdx = presets.findIndex((p) => p.title === name);
    if (existsIdx >= 0) {
      const ok = await showConfirm({
        title: "上書き確認",
        message: `「${name}」はすでに存在します。上書きしますか？`,
        okLabel: "上書きする",
        danger: false,
      });
      if (!ok) return;
      presets[existsIdx] = snapshotState(name, { presetName: name });
    } else {
      presets.unshift(snapshotState(name, { presetName: name }));
      presets = presets.slice(0, 50);
    }
    activePresetName = name;
    savedBaseline = serializeConfigForDiff();
    saveStorage(STORAGE_KEY_PRESETS, presets);
    elPresetNewNameInput.value = "";
    renderPresetUI();
    showToast(`プリセット「${name}」を保存しました`);
  });

  elPresetNewNameInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      elBtnSaveNewPreset.click();
    }
  });

  // 上書き保存
  elBtnOverwritePreset.addEventListener("click", () => {
    if (!activePresetName) return;
    const idx = presets.findIndex((p) => p.title === activePresetName);
    if (idx < 0) return;
    presets[idx] = snapshotState(activePresetName, { presetName: activePresetName });
    savedBaseline = serializeConfigForDiff();
    saveStorage(STORAGE_KEY_PRESETS, presets);
    renderPresetUI();
    showToast(`「${activePresetName}」を上書き保存しました`);
  });

  // プリセット削除
  elBtnDeletePreset.addEventListener("click", async () => {
    if (!activePresetName) return;
    const target = activePresetName;
    const ok = await showConfirm({
      title: "プリセットの削除",
      message: `プリセット「${target}」を削除しますか？（履歴側の名前ラベルは残ります）`,
      okLabel: "削除する",
      danger: true,
    });
    if (!ok) return;
    presets = presets.filter((p) => p.title !== target);
    saveStorage(STORAGE_KEY_PRESETS, presets);
    activePresetName = "";
    savedBaseline = "";
    renderPresetUI();
    showToast(`「${target}」を削除しました`);
  });

  // 着用キャラのメモ（ガチャ抽選に影響せず、コンタクトシートの6案も維持して共通条件だけ更新）
  elCharacterMemo.addEventListener("input", (e) => {
    state.characterMemo = e.target.value;
    promptManuallyEdited = false;
    renderPresetUI();
    renderPromptOnly();
  });

  // JSONインポート
  elBtnImportJson.addEventListener("click", () => {
    elImportJsonInput.value = "";
    elImportJsonInput.click();
  });

  elImportJsonInput.addEventListener("change", async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!parsed || !parsed.state || typeof parsed.state !== "object") {
        throw new Error("invalid json");
      }
      applySavedRecord({
        state: parsed.state,
        locks: parsed.locks || {},
        omitted: parsed.omitted || {},
      });
      if (parsed.presetName && presets.some((p) => p.title === parsed.presetName)) {
        activePresetName = parsed.presetName;
        savedBaseline = serializeConfigForDiff();
        renderPresetUI();
      }
      showToast("📂 JSONから設定を読み込みました");
    } catch {
      showToast("JSONの読み込みに失敗しました");
    }
  });

  // 変更履歴モーダル
  function openChangelogModal() {
    if (!elChangelogModal || !elChangelogList) return;
    elChangelogList.innerHTML = "";
    for (const entry of CHANGELOG) {
      const box = document.createElement("div");
      box.className = "changelog-entry";

      const head = document.createElement("div");
      head.className = "changelog-head";
      const ver = document.createElement("span");
      ver.className = "changelog-version";
      ver.textContent = entry.version;
      const date = document.createElement("span");
      date.className = "changelog-date";
      date.textContent = entry.date;
      head.appendChild(ver);
      head.appendChild(date);

      const ul = document.createElement("ul");
      ul.className = "changelog-items";
      for (const text of entry.items) {
        const li = document.createElement("li");
        li.textContent = text;
        ul.appendChild(li);
      }

      box.appendChild(head);
      box.appendChild(ul);
      elChangelogList.appendChild(box);
    }
    elChangelogModal.classList.remove("hidden");
  }

  if (elBtnOpenChangelog && elChangelogModal) {
    elBtnOpenChangelog.addEventListener("click", openChangelogModal);
    elBtnCloseChangelog.addEventListener("click", () => {
      elChangelogModal.classList.add("hidden");
    });
    elChangelogModal.addEventListener("click", (e) => {
      if (e.target === elChangelogModal) elChangelogModal.classList.add("hidden");
    });
    document.addEventListener("keydown", (e) => {
      if (elChangelogModal.classList.contains("hidden")) return;
      if (e.key === "Escape") {
        e.preventDefault();
        elChangelogModal.classList.add("hidden");
      }
    });
  }

  // Spaceキーでガチャ（入力欄にフォーカス中は除く）
  document.addEventListener("keydown", (e) => {
    if (e.code === "Space") {
      const tag = document.activeElement?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || tag === "BUTTON") return;
      if (!elSavedModal.classList.contains("hidden")) return;
      if (elConfirmModal && !elConfirmModal.classList.contains("hidden")) return;
      if (elChangelogModal && !elChangelogModal.classList.contains("hidden")) return;
      e.preventDefault();
      rollAll();
    }
  });

  // 初期表示（旧お気に入り移行→最初に1回だけ軽く描画）
  migrateLegacyFavorites();
  pruneHistory();
  state = ENGINE.rollCostume(state, locks, { omitted });
  renderAll(false);
})();
