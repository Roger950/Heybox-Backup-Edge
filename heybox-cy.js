/* HeyBox Up · CY read client (MIT), © 2026 Yoko. See LICENSE-HeyBox-Up.txt.
 * https://github.com/CYoJkoY/Yoko-ScriptCat-Scripts/tree/27838dfe1cc2e5a64c4c16ce6eefcdfbb3286ddb/scripts/heybox-up/src/core
 * Bundled locally for the isolated world. Read client only. No UI or site writes.
 */

(()=>{
'use strict';

  const REQUEST_TIMEOUT_MS=20000;
  // Only the logged-in user's read-only list endpoint can be requested.
  const fetch = async (address, options) => {
    const url=new URL(address);
    if (url.origin!=='https://api.xiaoheihe.cn' || url.pathname!==CY_API_PATH ||
        url.searchParams.get('only_cy')!=='1' || options.method && options.method!=='GET')
      throw Error('意外的请求，已停止。');
    const response=await globalThis.fetch(url.href,{...options,method:'GET',redirect:'error',cache:'no-store'});
    if(response.status===429)throw Error('小黑盒已限流，请稍后再试。');
    if(!response.ok)throw Error('小黑盒返回 HTTP '+response.status+'，请检查登录状态。');
    const data=await response.json();
    if(data?.status!=='ok')throw Error('小黑盒没有返回成功状态，请检查登录、验证或访问限制后再试。');
    const box=data.result;
    if(!Array.isArray(box) && !['links','list','comment_list'].some(k=>Array.isArray(box?.[k])))
      throw Error('无法识别 CY 列表格式，已停止，不会当作空收藏。');
    return {ok:true,json:async()=>data};
  };

/**
 * Narrowing helpers for values that arrive from the page, storage, or the
 * network. Every consumer keeps the original runtime behaviour by falling back
 * to the same empty value the released script used.
 */

function isRecord(value         )                                   {
  return typeof value === "object" && value !== null;
}

function asRecord(value         )                                 {
  return isRecord(value) ? value : null;
}

function isUnknownArray(value         )                     {
  return Array.isArray(value);
}

function asUnknownArray(value         )            {
  return Array.isArray(value) ? value : [];
}

function readStringField(record                         , key        )         {
  const value = record[key];
  return typeof value === "string" ? value : "";
}

function readFiniteNumber(value         )                {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function asElement(value         )                 {
  return value instanceof Element ? value : null;
}

function asHtmlElement(value         )                     {
  return value instanceof HTMLElement ? value : null;
}

function asInputElement(value         )                          {
  return value instanceof HTMLInputElement ? value : null;
}

function asButtonElement(value         )                           {
  return value instanceof HTMLButtonElement ? value : null;
}

/**
 * The hkey request signature: an MD5 digest plus a custom alphabet mapping and
 * the rotating checksum the site expects. The algorithm inputs must match the
 * released script byte for byte or the API rejects every request.
 */

const SIG_ALPHABET = "AB45STUVWZEFGJ6CH01D237IXYPQRKLMN89";

const MD5_SHIFTS                    = [
  7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
  5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
  4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
  6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
];

const MD5_TABLE                    = Array.from({ length: 64 }, (_, index) =>
  Math.floor(Math.abs(Math.sin(index + 1)) * 0x100000000) >>> 0,
);

function toUtf8Bytes(text        )           {
  const bytes           = [];
  for (const char of text) {
    const point = char.codePointAt(0) ?? 0;
    if (point < 0x80) {
      bytes.push(point);
    } else if (point < 0x800) {
      bytes.push(0xc0 | (point >> 6), 0x80 | (point & 0x3f));
    } else if (point < 0x10000) {
      bytes.push(0xe0 | (point >> 12), 0x80 | ((point >> 6) & 0x3f), 0x80 | (point & 0x3f));
    } else {
      bytes.push(
        0xf0 | (point >> 18),
        0x80 | ((point >> 12) & 0x3f),
        0x80 | ((point >> 6) & 0x3f),
        0x80 | (point & 0x3f),
      );
    }
  }
  return bytes;
}

function rotateLeft(value        , shift        )         {
  return ((value << shift) | (value >>> (32 - shift))) >>> 0;
}

function md5Hex(text        )         {
  const bytes = toUtf8Bytes(text);
  const bitLength = bytes.length * 8;
  bytes.push(0x80);
  while (bytes.length % 64 !== 56) bytes.push(0);
  const high = Math.floor(bitLength / 0x100000000) >>> 0;
  const low = bitLength >>> 0;
  for (const word of [low, high]) {
    bytes.push(word & 0xff, (word >>> 8) & 0xff, (word >>> 16) & 0xff, (word >>> 24) & 0xff);
  }

  let stateA = 0x67452301;
  let stateB = 0xefcdab89;
  let stateC = 0x98badcfe;
  let stateD = 0x10325476;

  for (let offset = 0; offset < bytes.length; offset += 64) {
    const words           = [];
    for (let index = 0; index < 16; index += 1) {
      const base = offset + index * 4;
      words.push(
        ((bytes[base] ?? 0) |
          ((bytes[base + 1] ?? 0) << 8) |
          ((bytes[base + 2] ?? 0) << 16) |
          ((bytes[base + 3] ?? 0) << 24)) >>>
          0,
      );
    }

    let a = stateA;
    let b = stateB;
    let c = stateC;
    let d = stateD;

    for (let index = 0; index < 64; index += 1) {
      let mix        ;
      let slot        ;
      if (index < 16) {
        mix = (b & c) | (~b & d);
        slot = index;
      } else if (index < 32) {
        mix = (d & b) | (~d & c);
        slot = (5 * index + 1) % 16;
      } else if (index < 48) {
        mix = b ^ c ^ d;
        slot = (3 * index + 5) % 16;
      } else {
        mix = c ^ (b | ~d);
        slot = (7 * index) % 16;
      }
      const sum = (a + mix + (MD5_TABLE[index] ?? 0) + (words[slot] ?? 0)) >>> 0;
      a = d;
      d = c;
      c = b;
      b = (b + rotateLeft(sum, MD5_SHIFTS[index] ?? 0)) >>> 0;
    }

    stateA = (stateA + a) >>> 0;
    stateB = (stateB + b) >>> 0;
    stateC = (stateC + c) >>> 0;
    stateD = (stateD + d) >>> 0;
  }

  let hex = "";
  for (const word of [stateA, stateB, stateC, stateD]) {
    for (let index = 0; index < 4; index += 1) {
      hex += ((word >>> (index * 8)) & 0xff).toString(16).padStart(2, "0");
    }
  }
  return hex;
}

// A negative end index selects the leading slice, which is what the release
// build sends for the timestamp and digest fragments.
function mapByAlphabet(value        , endIndex        )         {
  const source = endIndex < 0 ? SIG_ALPHABET.slice(0, endIndex) : SIG_ALPHABET;
  let mapped = "";
  for (let index = 0; index < value.length; index += 1) {
    mapped += source[value.charCodeAt(index) % source.length] ?? "";
  }
  return mapped;
}

function interleave(parts                   )         {
  const longest = Math.max(...parts.map((part) => part.length));
  let merged = "";
  for (let index = 0; index < longest; index += 1) {
    for (const part of parts) {
      if (index < part.length) merged += part[index] ?? "";
    }
  }
  return merged;
}

function xtime(value        )         {
  // The left shift must stay untruncated: the server algorithm keeps the high
  // bits, and masking them changes the checksum.
  return value & 0x80 ? ((value << 1) ^ 0x1b) & 0xff : value << 1;
}

function mixColumns(values          )           {
  const quartic = (value        )         => xtime(value) ^ value;
  const r = (value        )         => quartic(xtime(value));
  const y = (value        )         => r(quartic(xtime(value)));
  const g = (value        )         => y(value) ^ r(value) ^ quartic(value);
  const v0 = values[0] ?? 0;
  const v1 = values[1] ?? 0;
  const v2 = values[2] ?? 0;
  const v3 = values[3] ?? 0;
  values[0] = g(v0) ^ y(v1) ^ r(v2) ^ quartic(v3);
  values[1] = quartic(v0) ^ g(v1) ^ y(v2) ^ r(v3);
  values[2] = r(v0) ^ quartic(v1) ^ g(v2) ^ y(v3);
  values[3] = y(v0) ^ r(v1) ^ quartic(v2) ^ g(v3);
  return values;
}

function createSignature(path        , time        , nonce        )         {
  const normalizedPath = "/" + path.split("/").filter(Boolean).join("/") + "/";
  const seed = interleave([
    mapByAlphabet(String(time + 1), -2),
    mapByAlphabet(normalizedPath, 0),
    mapByAlphabet(nonce, 0),
  ]).slice(0, 20);
  const digest = md5Hex(seed);
  const tail = digest
    .slice(-6)
    .split("")
    .map((char) => char.charCodeAt(0));
  const checksum = String(
    mixColumns(tail).reduce((total, value) => total + value, 0) % 100,
  ).padStart(2, "0");
  return mapByAlphabet(digest.slice(0, 5), -4) + checksum;
}



/**
 * Request helpers shared by every API call: timeout aborts and cancellable
 * delays. Messages stay in the original Chinese because they surface in UI.
 */

function isAbortError(error         )          {
  return error instanceof DOMException && error.name === "AbortError";
}

function waitForDelay(ms        , signal                     )                {
  if (ms <= 0) return Promise.resolve();
  return new Promise      ((resolve, reject) => {
    if (signal?.aborted === true) {
      reject(signal.reason ?? new DOMException("请求已取消", "AbortError"));
      return;
    }
    const onAbort = ()       => {
      window.clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      reject(signal?.reason ?? new DOMException("请求已取消", "AbortError"));
    };
    const timer = window.setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

async function fetchWithTimeout(
  url        ,
  options              = {},
  timeoutMs         = REQUEST_TIMEOUT_MS,
)                    {
  const controller = new AbortController();
  const externalSignal = options.signal;
  const abortFromExternal = ()       => controller.abort(externalSignal?.reason);
  if (externalSignal?.aborted === true) controller.abort(externalSignal.reason);
  else externalSignal?.addEventListener("abort", abortFromExternal, { once: true });
  const timer = window.setTimeout(() => {
    controller.abort(new DOMException("请求超时", "TimeoutError"));
  }, timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    window.clearTimeout(timer);
    externalSignal?.removeEventListener("abort", abortFromExternal);
  }
}



/**
 * "Cha yan" (插眼) favourites: paging over the profile comment list, the
 * ten minute cache, and the card markup shared by the rail and favour page.
 */

const CY_API_PATH = "/bbs/app/profile/bbs/comment/list";
const CY_PAGE_SIZE = 20;
const CY_MAX_ITEMS = 200;
const CACHE_TTL_MS = 10 * 60 * 1000;
const CACHE_KEY_PREFIX = "heybox-up.cy.v2:";
const LINK_HREF_PREFIX = "/app/bbs/link/";

/**
 * One bounded read of the favourites endpoint. A batch stops at the item cap
 * or when the API says the list is done; hasNext mirrors the API's own
 * pagination signal instead of guessing from the item count.
 */

/** Cached list plus the pagination position a later load-more resumes from. */

function buildCyApiUrl(userId        , offset        )         {
  const time = Math.floor(Date.now() / 1000);
  const nonce = md5Hex(String(time) + String(Math.random())).toUpperCase();
  const hkey = createSignature(CY_API_PATH, time, nonce);
  const query = new URLSearchParams({
    os_type: "web",
    app: "heybox",
    client_type: "web",
    version: "999.0.4",
    web_version: "2.5",
    x_client_type: "web",
    x_app: "heybox_website",
    heybox_id: userId,
    x_os_type: "Windows",
    device_info: "Chrome",
    hkey: hkey,
    _time: String(time),
    nonce: nonce,
    userid: userId,
    only_cy: "1",
    filter_type: "0",
    enable_new_style_collect: "1",
    limit: String(CY_PAGE_SIZE),
    offset: String(offset),
    no_more: "false",
  });
  return "https://api.xiaoheihe.cn" + CY_API_PATH + "?" + query.toString();
}

// The favourites endpoint has shipped three shapes: a bare array, and
// result.links / result.list / result.comment_list. Anything else is an empty
// page so an object is never iterated as a list.
function readCyPageRecords(result         )            {
  if (Array.isArray(result)) return result;
  const record = asRecord(result);
  if (record === null) return [];
  for (const key of ["links", "list", "comment_list"]) {
    const value = record[key];
    if (Array.isArray(value)) return value;
  }
  return [];
}

// The new endpoint reports result.has_next === "1" while the old one used
// no_more; when both are absent an empty page ends the loop.
function readCyPageFinished(data                         , list                    )          {
  const nested = asRecord(data["result"]);
  const hasNext = data["has_next"] ?? (nested === null ? undefined : nested["has_next"]);
  if (hasNext === "0" || hasNext === 0 || hasNext === false) return true;
  if (hasNext === "1" || hasNext === 1 || hasNext === true) return false;
  if (data["no_more"] === true) return true;
  return list.length === 0;
}

// New payloads name the post linkid; older ones still send id.
function readCyLinkId(link                         )         {
  const raw = link["linkid"] ?? link["id"];
  if (raw === null || raw === undefined) return "";
  const text = String(raw).trim();
  return text === "" ? "" : text;
}

async function fetchCyPage(
  userId        ,
  offset        ,
  signal                     ,
)                  {
  const response = await fetchWithTimeout(buildCyApiUrl(userId, offset), {
    credentials: "include",
    headers: { accept: "application/json" },
    ...(signal === undefined || signal === null ? {} : { signal }),
  });
  if (!response.ok) throw new Error("接口返回 HTTP " + response.status);
  const raw          = await response.json();
  const data = asRecord(raw) ?? {};
  if (data["status"] !== "ok") throw new Error(describeCyApiFailure(data));
  const list = readCyPageRecords(data["result"]);
  return { list, noMore: readCyPageFinished(data, list) };
}

// Auth failures arrive with HTTP 200 and a status/msg pair. The raw messages
// mean nothing to a reader, so they collapse into one actionable sentence.
function describeCyApiFailure(data         )         {
  const record = asRecord(data);
  const rawMessage = record === null ? undefined : record["msg"];
  const message = typeof rawMessage === "string" ? rawMessage.trim() : "";
  if (message === "hkey 不能为空" || message.includes("注销") || message.includes("登录")) {
    return "登录状态已失效，请重新登录小黑盒后点击刷新。";
  }
  return message !== "" ? message : "接口返回失败状态";
}


globalThis.HeyboxReader=Object.freeze({fetchCyPage,pageSize:CY_PAGE_SIZE});
})();