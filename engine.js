/**
 * キャラ衣装ガチャ 抽選エンジン & 生成AI用プロンプト生成エンジン
 */

(function () {
  const DATA = window.COSTUME_DATA;

  // 3モード（ガチャ / AI任せ / なし）を許可するアイテム系キー
  const NONE_ALLOWED_KEYS = new Set([
    "top",
    "bottom",
    "outer",
    "footwear",
    "decoration",
    "headwear",
    "accessory",
  ]);

  /**
   * スロットの現在モードを返す（既存boolean互換）
   * @returns {"gacha"|"ai"|"none"}
   */
  function getSlotMode(omitted, key) {
    const val = omitted && omitted[key];
    if (val === "none" && NONE_ALLOWED_KEYS.has(key)) return "none";
    if (val === "ai" || val === true) return "ai";
    return "gacha";
  }

  const AI_PLACEHOLDER_JA = {
    top: "- トップス：衣装全体に合うデザインをAIにおまかせ（省略せず描くこと）",
    bottom: "- ボトムス：衣装全体に合うデザインをAIにおまかせ（省略せず描くこと）",
    outer: "- アウター：衣装全体に合うアウターをAIにおまかせ（羽織るアイテムを含めること）",
    footwear: "- 靴：衣装全体に合うデザインをAIにおまかせ（省略せず描くこと）",
    decoration: "- 装飾・ディテール：衣装全体に合う装飾をAIにおまかせ",
    headwear: "- ヘッドウェア：衣装全体に合うものをAIにおまかせ（何かしら着用させること）",
    accessory: "- 小物・アクセサリー：衣装全体に合うものをAIにおまかせ（1点以上取り入れること）",
  };

  const AI_PLACEHOLDER_EN = {
    top: "- Top: choose a suitable top that matches the outfit (include a top)",
    bottom: "- Bottom: choose a suitable bottom that matches the outfit (include bottoms)",
    outer: "- Outer layer: choose a suitable outer layer that matches the outfit (include an outer layer)",
    footwear: "- Footwear: choose suitable footwear that matches the outfit (include footwear)",
    decoration: "- Decorative details: choose suitable details that match the outfit",
    headwear: "- Headwear: choose suitable headwear that matches the outfit (include headwear)",
    accessory: "- Accessories: choose suitable accessories that match the outfit (include at least one)",
  };

  const NONE_LABEL_JA = {
    top: "- トップス：なし（上半身に別トップスを重ねない）",
    bottom: "- ボトムス：なし（ボトムスを付けない）",
    outer: "- アウター：なし（コートやジャケット等の羽織ものは着せない）",
    footwear: "- 靴：なし（裸足・靴は描かない）",
    decoration: "- 装飾・ディテール：なし（余計な装飾を足さないシンプル仕上げ）",
    headwear: "- ヘッドウェア：なし（帽子や髪飾り等で頭を覆わない）",
    accessory: "- 小物・アクセサリー：なし（装飾小物・バッグ等は持たせない）",
  };

  const NONE_LABEL_EN = {
    top: "- Top: none",
    bottom: "- Bottom: none",
    outer: "- Outer layer: none (no coat, jacket, cape, or cardigan)",
    footwear: "- Footwear: none (barefoot, no shoes)",
    decoration: "- Decorative details: none (clean and minimal with no extra ornaments)",
    headwear: "- Headwear: none (no hat or headwear)",
    accessory: "- Accessories: none (no jewelry, bag, gloves, scarf, or glasses)",
  };

  const AI_IMG_TAG_JA = {
    top: "衣装に合うトップス",
    bottom: "衣装に合うボトムス",
    outer: "衣装に合うアウター",
    footwear: "衣装に合う靴",
    decoration: "衣装に合う装飾ディテール",
    headwear: "衣装に合うヘッドウェア",
    accessory: "衣装に合う小物・アクセサリー",
  };

  const AI_IMG_TAG_EN = {
    top: "matching top",
    bottom: "matching bottoms",
    outer: "matching outer layer",
    footwear: "matching footwear",
    decoration: "matching decorative details",
    headwear: "matching headwear",
    accessory: "matching accessories",
  };

  const NEGATIVE_NONE_JA = {
    top: ["トップス", "シャツ", "ブラウス"],
    bottom: ["ボトムス", "パンツ", "スカート"],
    outer: ["コート", "ジャケット", "マント", "カーディガン"],
    footwear: ["靴", "ブーツ", "スニーカー", "サンダル"],
    decoration: ["過剰な装飾", "フリル", "レース", "刺繍"],
    headwear: ["帽子", "ヘッドウェア"],
    accessory: ["アクセサリー", "ジュエリー", "バッグ", "手袋", "マフラー", "眼鏡"],
  };

  const NEGATIVE_NONE_EN = {
    top: ["shirt", "blouse", "top"],
    bottom: ["pants", "skirt", "shorts"],
    outer: ["coat", "jacket", "cape", "cardigan"],
    footwear: ["shoes", "boots", "sneakers", "sandals", "footwear"],
    decoration: ["heavy ornaments", "frills", "lace", "embroidery"],
    headwear: ["hat", "headwear", "cap"],
    accessory: ["accessories", "jewelry", "bag", "gloves", "scarf", "glasses"],
  };

  function randomItem(arr) {
    if (!arr || arr.length === 0) return null;
    return arr[Math.floor(Math.random() * arr.length)];
  }

  function shuffle(arr) {
    const copy = arr.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  function findById(list, id) {
    return list.find((item) => item.id === id) || list[0];
  }

  function countTagMatches(itemTags, anchorTags) {
    if (!itemTags || !anchorTags || anchorTags.size === 0) return 0;
    let count = 0;
    for (const tag of itemTags) {
      if (anchorTags.has(tag)) count += 1;
    }
    return count;
  }

  /**
   * タグ重み付き抽選
   * @param {Array} candidates 候補配列
   * @param {Set<string>} anchorTags 基準タグ
   * @param {"royal"|"arrange"|"chaos"} level アレンジ度
   * @param {boolean} isTwistSlot アレンジモードで意図的にズラすスロットか
   */
  function pickWeighted(candidates, anchorTags, level, isTwistSlot = false) {
    if (!candidates || candidates.length === 0) return null;
    if (level === "chaos" || anchorTags.size === 0) {
      return randomItem(candidates);
    }

    const weighted = candidates.map((item) => {
      const matches = countTagMatches(item.tags, anchorTags);
      let weight = 1;

      if (level === "royal") {
        // 王道：タグ一致を強く優遇
        weight = matches > 0 ? Math.pow(matches + 1, 2.6) : 0.12;
      } else if (level === "arrange") {
        if (isTwistSlot) {
          // 意図的なズレ枠：あえて別タグの要素を少し優先して面白い掛け合わせを作る
          weight = matches === 0 ? 4.5 : matches === 1 ? 1.8 : 0.6;
        } else {
          // 通常枠：統一感を残しつつバリエーションも許容
          weight = matches > 0 ? matches * 2.2 + 0.8 : 0.4;
        }
      }
      return { item, weight };
    });

    const total = weighted.reduce((sum, entry) => sum + entry.weight, 0);
    let r = Math.random() * total;
    for (const entry of weighted) {
      r -= entry.weight;
      if (r <= 0) return entry.item;
    }
    return weighted[weighted.length - 1].item;
  }

  /**
   * 色系統専用のゆるやかな重み付き抽選
   * 複数タグ一致での暴走（特定色への偏り）を防ぎつつ、王道時の明らかなミスマッチは避ける
   */
  function pickColorFamilyWeighted(candidates, anchorTags, level) {
    if (!candidates || candidates.length === 0) return null;
    if (level === "chaos" || anchorTags.size === 0) {
      return randomItem(candidates);
    }

    const weighted = candidates.map((item) => {
      const matches = countTagMatches(item.tags, anchorTags);
      let weight = 1;

      if (level === "royal") {
        // 王道：0一致（例：ミリタリー×ピンク）は抑え、1一致以上は上限付きでゆるく並べる
        weight = matches > 0 ? 1.5 + Math.min(matches, 3) * 0.9 : 0.15;
      } else if (level === "arrange") {
        // アレンジ：特定色へ偏らないようフラット寄りにする
        weight = matches > 0 ? 1.2 + Math.min(matches, 2) * 0.35 : 0.6;
      }
      return { item, weight };
    });

    const total = weighted.reduce((sum, entry) => sum + entry.weight, 0);
    let r = Math.random() * total;
    for (const entry of weighted) {
      r -= entry.weight;
      if (r <= 0) return entry.item;
    }
    return weighted[weighted.length - 1].item;
  }

  function addTags(set, tags) {
    if (!tags) return;
    for (const t of tags) set.add(t);
  }

  /**
   * 現在の状態とロック状態から、未ロック項目だけをガチャで再抽選する
   */
  function rollCostume(state, locks, options = {}) {
    const omitted = options.omitted || {};
    const modeOf = (key) => getSlotMode(omitted, key);
    const isSkip = (key) => Boolean(locks[key] || modeOf(key) !== "gacha");
    const mode = state.mode; // "archetype" | "parts"
    const level = state.arrangeLevel; // "royal" | "arrange" | "chaos"
    const next = structuredClone(state);
    const twistSlots = new Set();

    // アレンジモード時は、1〜2スロットだけ意図的に別タグへズラす
    if (level === "arrange") {
      const twistPool =
        mode === "archetype"
          ? ["genre", "material", "decoration", "headwear", "accessory"]
          : ["material", "decoration", "outer", "headwear", "accessory"];
      const unlockedPool = twistPool.filter((key) => !isSkip(key));
      const count = unlockedPool.length >= 2 ? (Math.random() < 0.6 ? 2 : 1) : unlockedPool.length;
      for (const k of shuffle(unlockedPool).slice(0, count)) {
        twistSlots.add(k);
      }
    }

    // 基準タグ（アンカー）の収集
    const anchorTags = new Set();

    if (locks.bodyType && !omitted.bodyType && next.bodyType !== "any") {
      addTags(anchorTags, findById(DATA.bodyTypes, next.bodyType).tags);
    }

    if (mode === "archetype" && locks.archetype && !omitted.archetype) {
      addTags(anchorTags, findById(DATA.archetypes, next.archetype).tags);
    }
    if (locks.genre && !omitted.genre) {
      addTags(anchorTags, findById(DATA.genres, next.genre).tags);
    }
    if (mode === "parts") {
      if (locks.top && !omitted.top) addTags(anchorTags, findById(DATA.tops, next.top).tags);
      if (locks.bottom && !omitted.bottom) addTags(anchorTags, findById(DATA.bottoms, next.bottom).tags);
      if (locks.outer && !omitted.outer) addTags(anchorTags, findById(DATA.outers, next.outer).tags);
      if (locks.footwear && !omitted.footwear) addTags(anchorTags, findById(DATA.footwear, next.footwear).tags);
    }
    if (locks.material && !omitted.material) addTags(anchorTags, findById(DATA.materials, next.material).tags);
    if (locks.decoration && !omitted.decoration) addTags(anchorTags, findById(DATA.decorations, next.decoration).tags);
    if (locks.silhouette && !omitted.silhouette) addTags(anchorTags, findById(DATA.silhouettes, next.silhouette).tags);

    // 1. キャラ前提（未ロック時、たまには指定なしも含む軽めの抽選）
    if (!isSkip("bodyType")) {
      const picked = randomItem(DATA.bodyTypes);
      next.bodyType = picked.id;
    }

    // 2. コア決定（アンカーが無ければ最初に引いた要素を仮アンカーにする）
    if (mode === "archetype") {
      if (!isSkip("archetype")) {
        const picked = pickWeighted(DATA.archetypes, anchorTags, level, false);
        next.archetype = picked.id;
        addTags(anchorTags, picked.tags);
      }
      const arch = findById(DATA.archetypes, next.archetype);
      if (!isSkip("archetypeVariant")) {
        next.archetypeVariant = Math.floor(Math.random() * arch.variants.length);
      } else if (next.archetypeVariant >= arch.variants.length) {
        next.archetypeVariant = 0;
      }
    }

    if (!isSkip("genre")) {
      const picked = pickWeighted(DATA.genres, anchorTags, level, twistSlots.has("genre"));
      next.genre = picked.id;
      if (anchorTags.size === 0 || mode === "parts") {
        addTags(anchorTags, picked.tags);
      }
    }

    // 3. パーツ構成モードの各部位
    if (mode === "parts") {
      if (!isSkip("top")) {
        const picked = pickWeighted(DATA.tops, anchorTags, level, false);
        next.top = picked.id;
        addTags(anchorTags, picked.tags);
      }
      if (!isSkip("bottom")) {
        const picked = pickWeighted(DATA.bottoms, anchorTags, level, false);
        next.bottom = picked.id;
      }
      if (!isSkip("outer")) {
        const picked = pickWeighted(DATA.outers, anchorTags, level, twistSlots.has("outer"));
        next.outer = picked.id;
      }
      if (!isSkip("footwear")) {
        const picked = pickWeighted(DATA.footwear, anchorTags, level, false);
        next.footwear = picked.id;
      }
    }

    // 4. 共通スロット
    if (!isSkip("material")) {
      next.material = pickWeighted(DATA.materials, anchorTags, level, twistSlots.has("material")).id;
    }
    if (!isSkip("decoration")) {
      next.decoration = pickWeighted(DATA.decorations, anchorTags, level, twistSlots.has("decoration")).id;
    }
    if (!isSkip("silhouette")) {
      next.silhouette = pickWeighted(DATA.silhouettes, anchorTags, level, false).id;
    }
    if (!isSkip("headwear")) {
      next.headwear = pickWeighted(DATA.headwear, anchorTags, level, twistSlots.has("headwear")).id;
    }
    if (!isSkip("accessory")) {
      // ヘッドウェアが「なし」モードのときは、頭部・顔・耳まわり用の小物を抽選から除外する
      const accessoryCandidates =
        modeOf("headwear") === "none"
          ? DATA.accessories.filter((a) => a.area !== "head")
          : DATA.accessories;
      next.accessory = pickWeighted(accessoryCandidates, anchorTags, level, twistSlots.has("accessory")).id;
    }

    // 5. カラー設計（ベース色・キーカラー・配色ルール・カラートーン）
    if (!isSkip("baseColor")) {
      next.baseColor = pickColorFamilyWeighted(DATA.baseColors, anchorTags, level).id;
    }
    if (!isSkip("colorFamily")) {
      next.colorFamily = pickColorFamilyWeighted(DATA.colorFamilies, anchorTags, level).id;
    }
    if (!isSkip("colorHarmony")) {
      const harmonyPool =
        level === "royal"
          ? DATA.colorHarmonies.filter((h) => h.id !== "colorful")
          : DATA.colorHarmonies;
      next.colorHarmony = pickWeighted(harmonyPool, anchorTags, level, false).id;
    }
    if (!isSkip("colorTone")) {
      const tonePool =
        level === "royal"
          ? DATA.colorTones.filter((t) => t.id !== "muted_vivid_accent")
          : DATA.colorTones;
      next.colorTone = randomItem(tonePool).id;
    }

    // 6. 抽象レイヤー（ロック・省略されていない項目はランダム化）
    if (options.rollAbstract !== false) {
      for (const s of DATA.sliders) {
        if (!isSkip(`slider_${s.id}`)) {
          next.sliders[s.id] = Math.floor(Math.random() * 5) + 1;
        }
      }
      if (!isSkip("moods")) {
        const moodCount = Math.random() < 0.55 ? 2 : 1;
        next.moods = shuffle(DATA.moods)
          .slice(0, moodCount)
          .map((m) => m.id);
      }
    }

    // アレンジでズレ枠に選ばれたスロットを記録（UIでバッジ表示用）
    next._twistSlots = Array.from(twistSlots);
    return next;
  }

  /**
   * 特定の1スロットだけを引き直す
   */
  function rerollSingle(state, slotKey, omitted = {}) {
    const fakeLocks = {
      bodyType: true,
      archetype: true,
      archetypeVariant: true,
      genre: true,
      top: true,
      bottom: true,
      outer: true,
      footwear: true,
      material: true,
      decoration: true,
      silhouette: true,
      headwear: true,
      accessory: true,
      baseColor: true,
      colorFamily: true,
      colorHarmony: true,
      colorTone: true,
      moods: true,
    };
    for (const s of DATA.sliders) {
      fakeLocks[`slider_${s.id}`] = true;
    }

    if (slotKey === "palette") {
      fakeLocks.baseColor = false;
      fakeLocks.colorFamily = false;
      fakeLocks.colorHarmony = false;
      fakeLocks.colorTone = false;
    } else if (slotKey === "archetype") {
      fakeLocks.archetype = false;
      fakeLocks.archetypeVariant = false;
    } else {
      fakeLocks[slotKey] = false;
    }

    // 同じものが出たら最大5回リトライ
    let candidate = rollCostume(state, fakeLocks, { omitted });
    if (slotKey === "palette") {
      for (let i = 0; i < 4; i++) {
        if (
          candidate.baseColor !== state.baseColor ||
          candidate.colorFamily !== state.colorFamily ||
          candidate.colorHarmony !== state.colorHarmony ||
          candidate.colorTone !== state.colorTone
        ) {
          break;
        }
        candidate = rollCostume(state, fakeLocks, { omitted });
      }
    } else if (slotKey.startsWith("slider_")) {
      const sid = slotKey.replace("slider_", "");
      for (let i = 0; i < 4; i++) {
        if (candidate.sliders[sid] !== state.sliders[sid]) break;
        candidate = rollCostume(state, fakeLocks, { omitted });
      }
    } else if (slotKey === "moods") {
      // そのまま返す
    } else if (candidate[slotKey] === state[slotKey]) {
      for (let i = 0; i < 4; i++) {
        candidate = rollCostume(state, fakeLocks, { omitted });
        if (candidate[slotKey] !== state[slotKey]) break;
      }
    }
    return candidate;
  }

  /**
   * コンタクトシート用に、現在のロック・おまかせ設定を維持したまま複数案を内部抽選する
   */
  function generateContactSheetStates(state, locks = {}, omitted = {}, count = 6) {
    const results = [];
    const seen = new Set();

    const makeSignature = (s) => {
      if (s.mode === "archetype") {
        return `${s.archetype}|${s.archetypeVariant}|${s.genre}|${s.material}|${s.decoration}|${s.silhouette}|${s.colorFamily}`;
      }
      return `${s.top}|${s.bottom}|${s.outer}|${s.genre}|${s.material}|${s.silhouette}|${s.colorFamily}`;
    };

    for (let i = 0; i < count; i++) {
      let candidate = null;
      for (let attempt = 0; attempt < 6; attempt++) {
        candidate = rollCostume(state, locks, { omitted });
        const sig = makeSignature(candidate);
        if (!seen.has(sig)) {
          seen.add(sig);
          break;
        }
      }
      results.push(candidate);
    }
    return results;
  }

  /**
   * 生成AI貼り付け用プロンプトを生成
   * @param {object} state 現在の衣装設定
   * @param {"torso"|"dressup"|"turnaround"|"contact_sheet"} template プロンプト用途
   * @param {"ja"|"en"} lang 出力言語
   * @param {object} omitted AIおまかせ（プロンプトに出力しない）項目マップ
   * @param {object} outputOpts 出力オプション（includeDescription, contactSheetStates, locks）
   */
  function generatePrompt(state, template = "torso", lang = "ja", omitted = {}, outputOpts = {}) {
    const includeDescription = Boolean(outputOpts.includeDescription);
    const useArtStyle = template === "torso" || template === "turnaround" || template === "contact_sheet";
    const characterMemo = typeof state.characterMemo === "string" ? state.characterMemo.trim() : "";
    const body = findById(DATA.bodyTypes, state.bodyType);
    const artStyle = findById(DATA.artStyles, state.artStyle || "any");
    const genre = findById(DATA.genres, state.genre);
    const material = findById(DATA.materials, state.material);
    const decoration = findById(DATA.decorations, state.decoration);
    const silhouette = findById(DATA.silhouettes, state.silhouette);
    const headwear = findById(DATA.headwear, state.headwear);
    const accessory = findById(DATA.accessories, state.accessory);
    const baseColor = findById(DATA.baseColors, state.baseColor || "white");
    const colorFamily = findById(DATA.colorFamilies, state.colorFamily);
    const colorHarmony = findById(DATA.colorHarmonies, state.colorHarmony);
    const tone = findById(DATA.colorTones, state.colorTone);
    const selectedMoods = (state.moods || []).map((id) => findById(DATA.moods, id));

    const arch = findById(DATA.archetypes, state.archetype);
    const variant = arch.variants[state.archetypeVariant % arch.variants.length] || arch.variants[0];
    const top = findById(DATA.tops, state.top);
    const bottom = findById(DATA.bottoms, state.bottom);
    const outer = findById(DATA.outers, state.outer);
    const footwear = findById(DATA.footwear, state.footwear);

    const pushSection = (lines, heading, items) => {
      if (items.length === 0) return;
      lines.push("");
      lines.push(heading);
      lines.push(...items);
    };

    if (template === "contact_sheet") {
      const locks = outputOpts.locks || {};
      const sheetStates =
        Array.isArray(outputOpts.contactSheetStates) && outputOpts.contactSheetStates.length > 0
          ? outputOpts.contactSheetStates
          : generateContactSheetStates(state, locks, omitted, 6);
      const isShared = (key) => Boolean(locks[key]) && getSlotMode(omitted, key) === "gacha";
      const isVaried = (key) => !locks[key] && getSlotMode(omitted, key) === "gacha";

      const formatItemSummaryJa = (s) => {
        const parts = [];
        if (isVaried("bodyType")) {
          const b = findById(DATA.bodyTypes, s.bodyType);
          if (b.id !== "any") parts.push(`前提:${b.label}`);
        }
        if (isVaried("genre")) parts.push(`ジャンル:${findById(DATA.genres, s.genre).label}`);
        if (s.mode === "archetype") {
          const a = findById(DATA.archetypes, s.archetype);
          const v = a.variants[s.archetypeVariant % a.variants.length] || a.variants[0];
          if (isVaried("archetype")) {
            parts.push(isVaried("archetypeVariant") ? `衣装:${a.label}（${v.label}）` : `衣装:${a.label}`);
          } else if (isShared("archetype") && isVaried("archetypeVariant")) {
            parts.push(`差分:${v.label}`);
          }
        } else {
          if (isVaried("top")) parts.push(`トップス:${findById(DATA.tops, s.top).label}`);
          if (isVaried("bottom")) parts.push(`ボトムス:${findById(DATA.bottoms, s.bottom).label}`);
          if (isVaried("outer")) parts.push(`アウター:${findById(DATA.outers, s.outer).label}`);
          if (isVaried("footwear")) parts.push(`靴:${findById(DATA.footwear, s.footwear).label}`);
        }
        if (isVaried("material")) parts.push(`素材:${findById(DATA.materials, s.material).label}`);
        if (isVaried("decoration")) parts.push(`装飾:${findById(DATA.decorations, s.decoration).label}`);
        if (isVaried("silhouette")) parts.push(`シルエット:${findById(DATA.silhouettes, s.silhouette).label}`);
        if (isVaried("headwear")) parts.push(`頭:${findById(DATA.headwear, s.headwear).label}`);
        if (isVaried("accessory")) parts.push(`小物:${findById(DATA.accessories, s.accessory).label}`);

        const colorParts = [];
        if (isVaried("baseColor")) {
          colorParts.push(`ベース:${findById(DATA.baseColors, s.baseColor || "white").label}`);
        }
        if (isVaried("colorFamily")) {
          colorParts.push(`主役色:${findById(DATA.colorFamilies, s.colorFamily).label}`);
        }
        if (isVaried("colorHarmony")) colorParts.push(findById(DATA.colorHarmonies, s.colorHarmony).label);
        if (isVaried("colorTone")) colorParts.push(findById(DATA.colorTones, s.colorTone).label);
        if (colorParts.length > 0) parts.push(`色:${colorParts.join("・")}`);

        if (isVaried("moods") && Array.isArray(s.moods) && s.moods.length > 0) {
          parts.push(`雰囲気:${s.moods.map((id) => findById(DATA.moods, id).label).join("・")}`);
        }
        const sliderParts = [];
        for (const sl of DATA.sliders) {
          if (isVaried(`slider_${sl.id}`)) {
            sliderParts.push(`${sl.label}${s.sliders[sl.id] || 3}/5`);
          }
        }
        if (sliderParts.length > 0) parts.push(sliderParts.join("・"));

        return parts.length > 0 ? parts.join(" / ") : "共通条件をベースに、細部やシルエットをアレンジ";
      };

      const formatItemSummaryEn = (s) => {
        const parts = [];
        if (isVaried("bodyType")) {
          const b = findById(DATA.bodyTypes, s.bodyType);
          if (b.id !== "any") parts.push(`Framing: ${b.en}`);
        }
        if (isVaried("genre")) parts.push(`Genre: ${findById(DATA.genres, s.genre).en}`);
        if (s.mode === "archetype") {
          const a = findById(DATA.archetypes, s.archetype);
          const v = a.variants[s.archetypeVariant % a.variants.length] || a.variants[0];
          if (isVaried("archetype")) {
            parts.push(isVaried("archetypeVariant") ? `Base: ${a.en} (${v.en})` : `Base: ${a.en}`);
          } else if (isShared("archetype") && isVaried("archetypeVariant")) {
            parts.push(`Twist: ${v.en}`);
          }
        } else {
          if (isVaried("top")) parts.push(`Top: ${findById(DATA.tops, s.top).en}`);
          if (isVaried("bottom")) parts.push(`Bottom: ${findById(DATA.bottoms, s.bottom).en}`);
          if (isVaried("outer")) parts.push(`Outer: ${findById(DATA.outers, s.outer).en}`);
          if (isVaried("footwear")) parts.push(`Footwear: ${findById(DATA.footwear, s.footwear).en}`);
        }
        if (isVaried("material")) parts.push(`Material: ${findById(DATA.materials, s.material).en}`);
        if (isVaried("decoration")) parts.push(`Details: ${findById(DATA.decorations, s.decoration).en}`);
        if (isVaried("silhouette")) parts.push(`Silhouette: ${findById(DATA.silhouettes, s.silhouette).en}`);
        if (isVaried("headwear")) parts.push(`Headwear: ${findById(DATA.headwear, s.headwear).en}`);
        if (isVaried("accessory")) parts.push(`Accessory: ${findById(DATA.accessories, s.accessory).en}`);

        const colorParts = [];
        if (isVaried("baseColor")) {
          colorParts.push(`Base: ${findById(DATA.baseColors, s.baseColor || "white").en}`);
        }
        if (isVaried("colorFamily")) {
          colorParts.push(`Key: ${findById(DATA.colorFamilies, s.colorFamily).en}`);
        }
        if (isVaried("colorHarmony")) colorParts.push(findById(DATA.colorHarmonies, s.colorHarmony).en);
        if (isVaried("colorTone")) colorParts.push(findById(DATA.colorTones, s.colorTone).en);
        if (colorParts.length > 0) parts.push(`Color: ${colorParts.join(", ")}`);

        if (isVaried("moods") && Array.isArray(s.moods) && s.moods.length > 0) {
          parts.push(`Mood: ${s.moods.map((id) => findById(DATA.moods, id).en).join(", ")}`);
        }
        const sliderParts = [];
        for (const sl of DATA.sliders) {
          if (isVaried(`slider_${sl.id}`)) {
            sliderParts.push(`${sl.id} ${s.sliders[sl.id] || 3}/5`);
          }
        }
        if (sliderParts.length > 0) parts.push(sliderParts.join(", "));

        return parts.length > 0 ? parts.join(" / ") : "Vary silhouettes, layering, and details while keeping shared constraints";
      };

      if (lang === "ja") {
        const lines = [];
        lines.push("キャラクター衣装デザインのコンタクトシート（衣装案一覧）を作成してください。");
        lines.push("1枚の横長画像（16:9）に、3列×2行のグリッド（上段1〜3、下段4〜6）で異なる6案の衣装デザインを均等なサイズと間隔で並べてください。");
        lines.push("キャラクターの顔や髪は描かず、全案で同じシンプルなトルソー（マネキン）を使用し、正面からの全身図で統一してください。");
        lines.push("背景はシンプルな白（または薄いグレー）の無地とし、各案には番号（1〜6）だけを小さく添えてください。");

        const sharedItems = [];
        if (characterMemo) sharedItems.push(`- 着用キャラのイメージ（衣装デザインの参考のみ。キャラの顔・髪・本体は描かない）：${characterMemo}`);
        if (isShared("bodyType") && body.id !== "any") sharedItems.push(`- シルエットの前提：${body.label}`);
        if (isShared("genre")) sharedItems.push(`- ジャンル / 世界観：${genre.label}`);
        if (artStyle.id !== "any") sharedItems.push(`- 画風：${artStyle.label}`);
        if (state.mode === "archetype") {
          if (isShared("archetype")) {
            sharedItems.push(`- ベース衣装（定型）：${arch.label}（守りたい核：${arch.coreNote}）`);
            if (isShared("archetypeVariant")) {
              sharedItems.push(`- アレンジ差分：${variant.label}`);
            }
          }
        } else {
          for (const [k, lbl, obj] of [
            ["top", "トップス", top],
            ["bottom", "ボトムス", bottom],
            ["outer", "アウター", outer],
            ["footwear", "靴", footwear],
          ]) {
            const m = getSlotMode(omitted, k);
            if (m === "ai") sharedItems.push(AI_PLACEHOLDER_JA[k]);
            else if (m === "none") sharedItems.push(NONE_LABEL_JA[k]);
            else if (isShared(k)) sharedItems.push(`- ${lbl}：${obj.label}`);
          }
        }
        if (isShared("material")) sharedItems.push(`- メイン素材・質感：${material.label}`);
        for (const [k, lbl, obj] of [
          ["decoration", "装飾・ディテール", decoration],
          ["headwear", "ヘッドウェア", headwear],
          ["accessory", "小物・アクセサリー", accessory],
        ]) {
          const m = getSlotMode(omitted, k);
          if (m === "ai") sharedItems.push(AI_PLACEHOLDER_JA[k]);
          else if (m === "none") sharedItems.push(NONE_LABEL_JA[k]);
          else if (isShared(k)) sharedItems.push(`- ${lbl}：${obj.label}`);
        }
        if (isShared("silhouette")) sharedItems.push(`- シルエット・丈感：${silhouette.label}`);
        if (isShared("baseColor")) sharedItems.push(`- ベース色（土台）：${baseColor.label}`);
        if (isShared("colorFamily")) sharedItems.push(`- キーカラー（主役の色）：${colorFamily.label}`);
        if (isShared("colorHarmony")) sharedItems.push(`- 配色ルール：${colorHarmony.label}`);
        if (isShared("colorTone")) sharedItems.push(`- カラートーン：${tone.label}`);
        for (const s of DATA.sliders) {
          if (isShared(`slider_${s.id}`)) {
            const val = state.sliders[s.id] || 3;
            sharedItems.push(`- ${s.label}：${val}/5（${s.levels[val].ja}）`);
          }
        }
        if (isShared("moods") && selectedMoods.length > 0) {
          sharedItems.push(`- 全体の雰囲気：${selectedMoods.map((m) => m.label).join("、")}`);
        }
        pushSection(lines, "【共通条件（全案で固定）】", sharedItems);

        const variantLines = sheetStates.map((s, idx) => `${idx + 1}. ${formatItemSummaryJa(s)}`);
        pushSection(lines, "【6案のバリエーション（3×2グリッド）】", variantLines);

        lines.push("");
        lines.push("【出力形式・補足】");
        lines.push("- 各案同士が重ならないよう余白を取り、シルエットや配色の違いが一目で比較できるようにしてください。");
        lines.push("- 同系色ワントーン指定の案を除き、全身をキーカラー1色で塗りつぶさず、ベース色を土台（面積大）にしてトップス・ボトムス・アウター・小物でメリハリのあるリアルな配色にしてください。");
        lines.push("- 番号（1〜6）以外の余計な文字・ロゴ・透かしは入れないでください。");
        if (includeDescription) {
          lines.push("- 画像とあわせて、1〜6番それぞれの簡単なコンセプトとデザインの特徴をテキストでもまとめてください。");
        } else {
          lines.push("- 解説テキストは付けず、画像のみ出力してください。");
        }
        return lines.join("\n");
      }

      // English contact sheet
      const lines = [];
      lines.push("Create a clean costume design contact sheet displaying 6 distinct outfit variations arranged in a neat 3x2 grid layout (top row 1-3, bottom row 4-6) on a single 16:9 canvas.");
      lines.push("Show a full-body front view of each outfit on the same neutral featureless tailor's mannequin / torso with consistent scale, spacing, and lighting.");
      lines.push("Plain white (or very light gray) background, clean layout, numbered 1 to 6 in a small clean font. No character face or hair.");

      const sharedItems = [];
      if (characterMemo) sharedItems.push(`- Character concept (for outfit direction only; do not draw the character's face, hair, or body): ${characterMemo}`);
      if (isShared("bodyType") && body.id !== "any") sharedItems.push(`- Silhouette framing: ${body.en}`);
      if (isShared("genre")) sharedItems.push(`- Genre / World: ${genre.en}`);
      if (artStyle.id !== "any") sharedItems.push(`- Art style: ${artStyle.en}`);
      if (state.mode === "archetype") {
        if (isShared("archetype")) {
          sharedItems.push(`- Base archetype: ${arch.en} (keep core identity: ${arch.coreNoteEn})`);
          if (isShared("archetypeVariant")) {
            sharedItems.push(`- Variation twist: ${variant.en}`);
          }
        }
      } else {
        for (const [k, lbl, obj] of [
          ["top", "Top", top],
          ["bottom", "Bottom", bottom],
          ["outer", "Outer layer", outer],
          ["footwear", "Footwear", footwear],
        ]) {
          const m = getSlotMode(omitted, k);
          if (m === "ai") sharedItems.push(AI_PLACEHOLDER_EN[k]);
          else if (m === "none") sharedItems.push(NONE_LABEL_EN[k]);
          else if (isShared(k)) sharedItems.push(`- ${lbl}: ${obj.en}`);
        }
      }
      if (isShared("material")) sharedItems.push(`- Primary material: ${material.en}`);
      for (const [k, lbl, obj] of [
        ["decoration", "Decorative details", decoration],
        ["headwear", "Headwear", headwear],
        ["accessory", "Accessories", accessory],
      ]) {
        const m = getSlotMode(omitted, k);
        if (m === "ai") sharedItems.push(AI_PLACEHOLDER_EN[k]);
        else if (m === "none") sharedItems.push(NONE_LABEL_EN[k]);
        else if (isShared(k)) sharedItems.push(`- ${lbl}: ${obj.en}`);
      }
      if (isShared("silhouette")) sharedItems.push(`- Silhouette: ${silhouette.en}`);
      if (isShared("baseColor")) sharedItems.push(`- Base color (neutral foundation): ${baseColor.en}`);
      if (isShared("colorFamily")) sharedItems.push(`- Key color (main accent): ${colorFamily.en}`);
      if (isShared("colorHarmony")) sharedItems.push(`- Harmony style: ${colorHarmony.en}`);
      if (isShared("colorTone")) sharedItems.push(`- Color tone: ${tone.en}`);
      for (const s of DATA.sliders) {
        if (isShared(`slider_${s.id}`)) {
          const val = state.sliders[s.id] || 3;
          sharedItems.push(`- ${s.id.charAt(0).toUpperCase() + s.id.slice(1)}: ${val}/5 (${s.levels[val].en})`);
        }
      }
      if (isShared("moods") && selectedMoods.length > 0) {
        sharedItems.push(`- Mood keywords: ${selectedMoods.map((m) => m.en).join(", ")}`);
      }
      pushSection(lines, "## Shared Constraints (All 6 Designs)", sharedItems);

      const variantLines = sheetStates.map((s, idx) => `${idx + 1}. ${formatItemSummaryEn(s)}`);
      pushSection(lines, "## 6 Outfit Variations (3x2 Grid)", variantLines);

      lines.push("");
      lines.push("## Output Format");
      lines.push("- Keep generous margins between designs so no elements overlap and silhouettes/colors are easy to compare.");
      lines.push("- Unless specified as tonal monochrome, do not color an entire outfit in a single key color; use the base color for the larger areas and balance the key color across tops, bottoms, outerwear, or accessories.");
      lines.push("- No extra text, labels, logos, or watermarks other than the small numbers 1 to 6.");
      if (includeDescription) {
        lines.push("- Alongside the image, include a short written breakdown summarizing designs 1 through 6.");
      } else {
        lines.push("- Output the image only, with no explanation text.");
      }
      return lines.join("\n");
    }

    if (lang === "ja") {
      const lines = [];
      if (template === "torso") {
        lines.push("以下の条件をもとに、新しい衣装デザインを考案し、衣装ディスプレイ用のトルソー（マネキン）に着せた画像を前面・背面の両方が分かるように作成してください。");
        lines.push("キャラクターの顔や髪は描かず、衣装そのもののシルエット・構造・素材の質感がはっきり見えるシンプルな背景にしてください。");
      } else if (template === "dressup") {
        lines.push("キャラクターの顔・髪型・体型・雰囲気はそのまま維持し、衣装だけを以下の内容に着せ替えてください。");
        lines.push("新しい衣装のディテールと配色がはっきり分かるように描写してください。");
      } else {
        lines.push("以下の条件をもとに、キャラクターの顔や髪は描かず、トルソー（マネキン）に着せた衣装の三面図（正面・横・背面）を1枚の画像で作成してください。");
        lines.push("各アングルを並べて見やすく配置し、特徴的なデザインや構造のポイントに短い一言メモ（注釈）を添えてください。");
      }

      const basicItems = [];
      if (characterMemo) {
        basicItems.push(
          template === "dressup"
            ? `- 着用キャラのイメージ（衣装アレンジの参考のみ）：${characterMemo}`
            : `- 着用キャラのイメージ（衣装デザインの参考のみ。キャラの顔・髪・本体は描かない）：${characterMemo}`
        );
      }
      if (!omitted.bodyType && body.id !== "any") {
        basicItems.push(`- シルエットの前提：${body.label}`);
      }
      if (!omitted.genre) {
        basicItems.push(`- ジャンル / 世界観：${genre.label}`);
      }
      if (useArtStyle && artStyle.id !== "any") {
        basicItems.push(`- 画風：${artStyle.label}`);
      }
      pushSection(lines, "【基本設定】", basicItems);

      const structureItems = [];
      if (state.mode === "archetype") {
        if (getSlotMode(omitted, "archetype") === "gacha") {
          structureItems.push(`- ベース衣装（定型）：${arch.label}`);
          structureItems.push(`  - 守りたい核：${arch.coreNote}`);
          if (getSlotMode(omitted, "archetypeVariant") === "gacha") {
            structureItems.push(`  - アレンジ差分：${variant.label}`);
          }
        }
      } else {
        for (const [k, lbl, obj] of [
          ["top", "トップス", top],
          ["bottom", "ボトムス", bottom],
          ["outer", "アウター", outer],
          ["footwear", "靴", footwear],
        ]) {
          const m = getSlotMode(omitted, k);
          if (m === "ai") structureItems.push(AI_PLACEHOLDER_JA[k]);
          else if (m === "none") structureItems.push(NONE_LABEL_JA[k]);
          else structureItems.push(`- ${lbl}：${obj.label}`);
        }
      }
      if (getSlotMode(omitted, "material") === "gacha") structureItems.push(`- メイン素材・質感：${material.label}`);
      {
        const m = getSlotMode(omitted, "decoration");
        if (m === "ai") structureItems.push(AI_PLACEHOLDER_JA.decoration);
        else if (m === "none") structureItems.push(NONE_LABEL_JA.decoration);
        else structureItems.push(`- 装飾・ディテール：${decoration.label}`);
      }
      if (getSlotMode(omitted, "silhouette") === "gacha") structureItems.push(`- シルエット・丈感：${silhouette.label}`);
      for (const [k, lbl, obj] of [
        ["headwear", "ヘッドウェア", headwear],
        ["accessory", "小物・アクセサリー", accessory],
      ]) {
        const m = getSlotMode(omitted, k);
        if (m === "ai") structureItems.push(AI_PLACEHOLDER_JA[k]);
        else if (m === "none") structureItems.push(NONE_LABEL_JA[k]);
        else structureItems.push(`- ${lbl}：${obj.label}`);
      }
      pushSection(lines, "【衣装の構成】", structureItems);

      const colorItems = [];
      if (!omitted.baseColor) colorItems.push(`- ベース色（土台）：${baseColor.label}`);
      if (!omitted.colorFamily) colorItems.push(`- キーカラー（主役の色）：${colorFamily.label}`);
      if (!omitted.colorHarmony) colorItems.push(`- 配色ルール：${colorHarmony.label}`);
      if (!omitted.colorTone) colorItems.push(`- カラートーン：${tone.label}`);
      if (colorItems.length > 0) {
        if (!omitted.baseColor && baseColor.id === "same_as_key") {
          colorItems.push("※キーカラーの濃淡グラデーションでまとめるワントーンコーデにし、素材感や明度差でメリハリをつけてください。");
        } else {
          colorItems.push("※全身をキーカラー1色で塗りつぶさず、ベース色を面積の大きい土台にし、トップス・ボトムス・アウター・小物で自然にメリハリをつけてください。");
        }
        colorItems.push("※具体的な色名・濃淡・配色比率は、上記の方向性に沿ってバランス良く決めてください。");
      }
      pushSection(lines, "【カラー設計】", colorItems);

      const directionItems = [];
      for (const s of DATA.sliders) {
        if (!omitted[`slider_${s.id}`]) {
          const val = state.sliders[s.id] || 3;
          directionItems.push(`- ${s.label}：${val}/5（${s.levels[val].ja}）`);
        }
      }
      if (!omitted.moods && selectedMoods.length > 0) {
        directionItems.push(`- 全体の雰囲気：${selectedMoods.map((m) => m.label).join("、")}`);
      }
      pushSection(lines, "【デザインの方向性（全体バランス）】", directionItems);

      lines.push("");
      lines.push("【出力形式・補足】");
      if (template === "torso") {
        lines.push("- トルソーの前面と背面を並べて見やすく配置してください。");
      } else if (template === "turnaround") {
        lines.push("- 正面・横・背面の整合性を保ち、特徴的な箇所に短い一言の注釈を添えてください。");
      } else {
        lines.push("- キャラクターの元の特徴を崩さず、着せ替えた衣装の構造や重ね着が自然になじむよう丁寧に描写してください。");
      }
      if (includeDescription) {
        lines.push("- 画像とあわせて、衣装のコンセプトや正面・背面の細部、配色・素材バランスについての詳細な解説も出力してください。");
      } else {
        lines.push("- 解説テキストは付けず、画像のみ出力してください。");
      }

      return lines.join("\n");
    }

    // English version
    const lines = [];
    if (template === "torso") {
      lines.push("Design a new outfit based on the specifications below and display it on a featureless tailor's mannequin / torso showing both front and back views side by side.");
      lines.push("Do not add a character face or hair. Use a clean, simple background so the silhouette, garment layers, and materials are easy to read.");
    } else if (template === "dressup") {
      lines.push("Keep the character's face, hairstyle, body proportions, and overall vibe intact, and change only the outfit to the following design.");
      lines.push("Render the new outfit clearly so every detail, layer, and color placement is easy to read.");
    } else {
      lines.push("Create an outfit turnaround sheet (front, side, and back views) displayed on a featureless tailor's mannequin / torso based on the specifications below.");
      lines.push("Keep all three angles consistent on a clean, simple background, and add brief one-line callout notes pointing out the signature features.");
    }

    const basicItems = [];
    if (characterMemo) {
      basicItems.push(
        template === "dressup"
          ? `- Character concept (for outfit styling reference only): ${characterMemo}`
          : `- Character concept (for outfit direction only; do not draw the character's face, hair, or body): ${characterMemo}`
      );
    }
    if (!omitted.bodyType && body.id !== "any") {
      basicItems.push(`- Silhouette framing: ${body.en}`);
    }
    if (!omitted.genre) {
      basicItems.push(`- Genre / World: ${genre.en}`);
    }
    if (useArtStyle && artStyle.id !== "any") {
      basicItems.push(`- Art style: ${artStyle.en}`);
    }
    pushSection(lines, "## Core Direction", basicItems);

    const structureItems = [];
    if (state.mode === "archetype") {
      if (getSlotMode(omitted, "archetype") === "gacha") {
        structureItems.push(`- Base archetype: ${arch.en}`);
        structureItems.push(`  - Core identity to keep: ${arch.coreNoteEn}`);
        if (getSlotMode(omitted, "archetypeVariant") === "gacha") {
          structureItems.push(`  - Variation twist: ${variant.en}`);
        }
      }
    } else {
      for (const [k, lbl, obj] of [
        ["top", "Top", top],
        ["bottom", "Bottom", bottom],
        ["outer", "Outer layer", outer],
        ["footwear", "Footwear", footwear],
      ]) {
        const m = getSlotMode(omitted, k);
        if (m === "ai") structureItems.push(AI_PLACEHOLDER_EN[k]);
        else if (m === "none") structureItems.push(NONE_LABEL_EN[k]);
        else structureItems.push(`- ${lbl}: ${obj.en}`);
      }
    }
    if (getSlotMode(omitted, "material") === "gacha") structureItems.push(`- Primary material: ${material.en}`);
    {
      const m = getSlotMode(omitted, "decoration");
      if (m === "ai") structureItems.push(AI_PLACEHOLDER_EN.decoration);
      else if (m === "none") structureItems.push(NONE_LABEL_EN.decoration);
      else structureItems.push(`- Decorative details: ${decoration.en}`);
    }
    if (getSlotMode(omitted, "silhouette") === "gacha") structureItems.push(`- Silhouette: ${silhouette.en}`);
    for (const [k, lbl, obj] of [
      ["headwear", "Headwear", headwear],
      ["accessory", "Accessories", accessory],
    ]) {
      const m = getSlotMode(omitted, k);
      if (m === "ai") structureItems.push(AI_PLACEHOLDER_EN[k]);
      else if (m === "none") structureItems.push(NONE_LABEL_EN[k]);
      else structureItems.push(`- ${lbl}: ${obj.en}`);
    }
    pushSection(lines, "## Outfit Structure", structureItems);

    const colorItems = [];
    if (!omitted.baseColor) colorItems.push(`- Base color (foundation): ${baseColor.en}`);
    if (!omitted.colorFamily) colorItems.push(`- Key color (main accent): ${colorFamily.en}`);
    if (!omitted.colorHarmony) colorItems.push(`- Harmony style: ${colorHarmony.en}`);
    if (!omitted.colorTone) colorItems.push(`- Color tone: ${tone.en}`);
    if (colorItems.length > 0) {
      if (!omitted.baseColor && baseColor.id === "same_as_key") {
        colorItems.push("Style as a cohesive tonal monochrome outfit using varied shades and textures of the key color.");
      } else {
        colorItems.push("Do not paint the entire outfit in one single key color; use the base color for the larger areas and distribute the key color naturally across tops, bottoms, outerwear, or accessories.");
      }
      colorItems.push("Choose the specific shades, lightness, and color ratios freely to best fit the direction above.");
    }
    pushSection(lines, "## Color Design", colorItems);

    const directionItems = [];
    for (const s of DATA.sliders) {
      if (!omitted[`slider_${s.id}`]) {
        const val = state.sliders[s.id] || 3;
        directionItems.push(`- ${s.id.charAt(0).toUpperCase() + s.id.slice(1)}: ${val}/5 (${s.levels[val].en})`);
      }
    }
    if (!omitted.moods && selectedMoods.length > 0) {
      directionItems.push(`- Mood keywords: ${selectedMoods.map((m) => m.en).join(", ")}`);
    }
    pushSection(lines, "## Abstract Design Direction", directionItems);

    lines.push("");
    lines.push("## Output Format");
    if (template === "torso") {
      lines.push("- Show both front and back views clearly side by side with coherent construction and clean layering.");
    } else if (template === "turnaround") {
      lines.push("- Keep front, side, and back views consistent, with brief one-line callout notes on signature details.");
    } else {
      lines.push("- Preserve the character's identity while making the new outfit fit naturally with clean layering and coherent structure.");
    }
    if (includeDescription) {
      lines.push("- Alongside the image, include a detailed written breakdown of the concept, front/back details, and color/material balance.");
    } else {
      lines.push("- Output the image only, with no explanation text.");
    }

    return lines.join("\n");
  }

  /**
   * 画像生成専用AI向けのタグ / キーワード形式プロンプトを生成（否定文を含めない）
   */
  function generateImagePrompt(state, template = "torso", lang = "ja", omitted = {}, outputOpts = {}) {
    const isJa = lang === "ja";
    const pick = (obj) => (isJa ? obj.label : obj.en);
    const locks = outputOpts.locks || {};
    const artStyle = findById(DATA.artStyles, state.artStyle || "any");
    const body = findById(DATA.bodyTypes, state.bodyType);
    const genre = findById(DATA.genres, state.genre);
    const baseColor = findById(DATA.baseColors, state.baseColor || "white");
    const colorFamily = findById(DATA.colorFamilies, state.colorFamily);
    const colorHarmony = findById(DATA.colorHarmonies, state.colorHarmony);
    const tone = findById(DATA.colorTones, state.colorTone);
    const selectedMoods = (state.moods || []).map((id) => findById(DATA.moods, id));

    const pushStateTags = (tags, s, onlyCheck = null) => {
      const allow = (key) => (getSlotMode(omitted, key) === "gacha" && (onlyCheck ? onlyCheck(key) : true));
      const pushItemTag = (key, list, val) => {
        const m = getSlotMode(omitted, key);
        if (m === "none") return;
        if (m === "ai") {
          if (!onlyCheck || onlyCheck(key)) {
            tags.push(isJa ? AI_IMG_TAG_JA[key] : AI_IMG_TAG_EN[key]);
          }
          return;
        }
        if (onlyCheck && !onlyCheck(key)) return;
        tags.push(pick(findById(list, val)));
      };
      if (allow("genre")) tags.push(pick(findById(DATA.genres, s.genre)));
      if (s.mode === "archetype") {
        const a = findById(DATA.archetypes, s.archetype);
        const v = a.variants[s.archetypeVariant % a.variants.length] || a.variants[0];
        if (allow("archetype")) tags.push(pick(a));
        if (allow("archetypeVariant")) tags.push(isJa ? v.label : v.en);
      } else {
        pushItemTag("top", DATA.tops, s.top);
        pushItemTag("bottom", DATA.bottoms, s.bottom);
        pushItemTag("outer", DATA.outers, s.outer);
        pushItemTag("footwear", DATA.footwear, s.footwear);
      }
      if (allow("material")) tags.push(pick(findById(DATA.materials, s.material)));
      pushItemTag("decoration", DATA.decorations, s.decoration);
      if (allow("silhouette")) tags.push(pick(findById(DATA.silhouettes, s.silhouette)));
      pushItemTag("headwear", DATA.headwear, s.headwear);
      pushItemTag("accessory", DATA.accessories, s.accessory);
      if (allow("baseColor")) {
        tags.push(isJa ? `${findById(DATA.baseColors, s.baseColor || "white").label}ベース` : `${findById(DATA.baseColors, s.baseColor || "white").en} base color`);
      }
      if (allow("colorFamily")) {
        tags.push(isJa ? `キーカラー:${findById(DATA.colorFamilies, s.colorFamily).label}` : `${findById(DATA.colorFamilies, s.colorFamily).en} key accent`);
      }
      if (allow("colorHarmony")) tags.push(pick(findById(DATA.colorHarmonies, s.colorHarmony)));
      if (allow("colorTone")) tags.push(pick(findById(DATA.colorTones, s.colorTone)));
      if (allow("moods") && Array.isArray(s.moods) && s.moods.length > 0) {
        for (const mId of s.moods) tags.push(pick(findById(DATA.moods, mId)));
      }
    };

    if (template === "contact_sheet") {
      const sheetStates =
        Array.isArray(outputOpts.contactSheetStates) && outputOpts.contactSheetStates.length > 0
          ? outputOpts.contactSheetStates
          : generateContactSheetStates(state, locks, omitted, 6);

      const header = isJa
        ? ["衣装デザイン コンタクトシート", "6案一覧", "3x2グリッド", "16:9", "全身正面", "同一トルソー・マネキン", "白無地背景", "均等配置", "番号1-6"]
        : ["costume design contact sheet", "6 distinct outfit variations", "3x2 grid", "16:9", "full body front view", "featureless tailor mannequin torso", "plain white background", "consistent scale", "numbered 1 to 6"];
      if (artStyle.id !== "any") header.push(pick(artStyle));
      if (!omitted.bodyType && body.id !== "any") header.push(pick(body));
      pushStateTags(header, state, (k) => Boolean(locks[k]));

      const lines = [header.join(", ")];
      sheetStates.forEach((s, idx) => {
        const vTags = [];
        pushStateTags(vTags, s, (k) => !locks[k]);
        lines.push(`${idx + 1}: ${vTags.join(", ")}`);
      });
      return lines.join("\n");
    }

    const tags = [];
    if (template === "torso") {
      tags.push(...(isJa ? ["衣装デザイン", "トルソー・マネキン着用", "前面と背面", "シンプル無地背景"] : ["outfit design", "featureless tailor mannequin torso", "front and back view side by side", "plain simple background"]));
    } else if (template === "turnaround") {
      tags.push(...(isJa ? ["衣装三面図", "トルソー・マネキン着用", "正面・横・背面", "設定画", "シンプル無地背景", "短い一言メモ"] : ["outfit turnaround sheet", "featureless tailor mannequin torso", "front side back view", "character costume concept sheet", "plain simple background", "brief callout notes"]));
    } else {
      tags.push(...(isJa ? ["同じキャラクターの衣装変更", "着せ替え", "元の顔と髪型を維持", "衣装ディテール鮮明"] : ["same character", "outfit change", "preserve original face and hairstyle", "detailed clothing"]));
    }

    if (template !== "dressup" && artStyle.id !== "any") tags.push(pick(artStyle));
    if (!omitted.bodyType && body.id !== "any") tags.push(pick(body));
    pushStateTags(tags, state);
    if (!isJa) {
      if (baseColor.id === "same_as_key") tags.push("tonal monochrome outfit");
      else tags.push("balanced multi-color outfit");
    } else {
      if (baseColor.id === "same_as_key") tags.push("同系色ワントーンコーデ");
      else tags.push("メリハリ配色");
    }
    void genre;
    void colorFamily;
    void colorHarmony;
    void tone;
    void selectedMoods;
    return tags.filter(Boolean).join(", ");
  }

  /**
   * 画像生成専用AI向けのネガティブプロンプトを動的生成
   */
  function generateNegativePrompt(state, template = "torso", lang = "ja", omitted = {}) {
    const isJa = lang === "ja";
    const items = [];

    if (template === "dressup") {
      items.push(...(isJa ? ["顔の改変", "髪型の変更", "体型の変化"] : ["altered face", "different hairstyle", "changed body proportions"]));
    } else {
      items.push(...(isJa ? ["人物の顔", "顔のパーツ", "髪", "キャラクターポートレート"] : ["human face", "facial features", "hair", "character portrait"]));
    }

    items.push(...(isJa ? ["複雑な背景", "風景", "透かし", "ロゴ", "署名", "ぼやけ", "低画質"] : ["complex background", "scenery", "watermark", "logo", "signature", "blurry", "low quality"]));

    if (template === "torso" || template === "contact_sheet") {
      items.push(...(isJa ? ["テキスト", "キャプション", "ラベル"] : ["text", "captions", "labels"]));
    } else if (template === "turnaround") {
      items.push(...(isJa ? ["長文テキスト", "読めない文字"] : ["long text", "messy text"]));
    }

    if (template === "contact_sheet") {
      items.push(...(isJa ? ["衣装の重なり", "窮屈な配置", "見切れ"] : ["overlapping outfits", "crowded layout", "cropped", "cut off"]));
      if (!omitted.baseColor && (state.baseColor || "white") !== "same_as_key") {
        items.push(isJa ? "全身単色" : "single-color outfit");
      }
    }

    const negMap = isJa ? NEGATIVE_NONE_JA : NEGATIVE_NONE_EN;
    const noneKeys =
      state.mode === "parts"
        ? ["top", "bottom", "outer", "footwear", "decoration", "headwear", "accessory"]
        : ["decoration", "headwear", "accessory"];
    for (const k of noneKeys) {
      if (getSlotMode(omitted, k) === "none" && negMap[k]) {
        items.push(...negMap[k]);
      }
    }

    return items.join(", ");
  }

  window.COSTUME_ENGINE = {
    NONE_ALLOWED_KEYS,
    getSlotMode,
    findById,
    rollCostume,
    rerollSingle,
    generateContactSheetStates,
    generatePrompt,
    generateImagePrompt,
    generateNegativePrompt,
  };
})();
