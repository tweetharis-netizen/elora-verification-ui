/**
 * studioStreamParser.ts
 * High-precision stream parser for Elora Copilot.
 * Handles dual-payload outputs (HTML5 Canvas Games + JSON Question Arrays)
 * regardless of leading conversational text or incomplete stream deltas.
 */

export interface ParsedQuestion {
  id: string;
  questionText: string;
  type: 'multiple_choice' | 'short_answer' | 'open_ended';
  options?: string[];
  correctAnswer?: string;
  reasoning?: string;
  points?: number;
}

export interface StreamParseResult {
  artifactCode: string | null;
  questions: ParsedQuestion[];
  cleanChatText: string;
}

/**
 * Extracts an HTML5 Canvas artifact block from response text anywhere in the string.
 */
export function extractArtifact(text: string): string | null {
  if (!text) return null;

  // 1. Regex captures ```artifact or ```html blocks anywhere in the text
  const artifactRegex = /```(?:artifact|html)\s*([\s\S]*?)(?:```|$)/i;
  const match = text.match(artifactRegex);

  if (match && match[1]) {
    const code = match[1].trim();
    if (
      code.includes('<canvas') ||
      code.includes('<!DOCTYPE') ||
      code.includes('<html') ||
      code.includes('window.onload') ||
      code.includes('getContext') ||
      code.includes('<script')
    ) {
      return injectErrorBoundary(code);
    }
  }

  // 2. Direct <!DOCTYPE html> document extraction (fenced or unfenced)
  const doctypeMatch = text.match(/<!DOCTYPE\s+html[\s\S]*?(?:<\/html>|$)/i);
  if (doctypeMatch && doctypeMatch[0]) {
    const code = doctypeMatch[0].trim();
    if (
      code.includes('<canvas') ||
      code.includes('getContext') ||
      code.includes('requestAnimationFrame') ||
      code.includes('<script') ||
      code.includes('window.onload')
    ) {
      return injectErrorBoundary(code);
    }
  }

  // 3. Direct <html document extraction
  const htmlDocMatch = text.match(/<html[\s\S]*?(?:<\/html>|$)/i);
  if (htmlDocMatch && htmlDocMatch[0]) {
    const code = htmlDocMatch[0].trim();
    if (
      code.includes('<canvas') ||
      code.includes('getContext') ||
      code.includes('requestAnimationFrame') ||
      code.includes('<script') ||
      code.includes('window.onload')
    ) {
      return injectErrorBoundary(code);
    }
  }

  // 4. Canvas document fallback
  const trimmed = text.trim();
  if (
    (trimmed.startsWith('<!DOCTYPE html') || trimmed.startsWith('<html') || trimmed.includes('<canvas')) &&
    (trimmed.includes('getContext') || trimmed.includes('requestAnimationFrame') || trimmed.includes('<script') || trimmed.includes('window.onload'))
  ) {
    return injectErrorBoundary(trimmed);
  }

  return null;
}

/**
 * Check if an error message or stack trace is related to asset loading or canvas draw failures.
 */
export function isAssetRelatedError(msg?: string, stack?: string): boolean {
  const text = `${msg || ''} ${stack || ''}`.toLowerCase();
  return (
    text.includes('drawimage') ||
    text.includes('htmlimageelement') ||
    text.includes('broken') ||
    text.includes('invalidstateerror') ||
    text.includes('failed to load resource') ||
    text.includes('net::err_') ||
    text.includes('404') ||
    text.includes('image load') ||
    text.includes('image element') ||
    text.includes('img')
  );
}

export function injectErrorBoundary(htmlCode: string): string {
  if (htmlCode.includes('__elora_error_boundary__')) return htmlCode;

  const errorScript = `
<script id="__elora_error_boundary__">
(function() {
  if (window.__elora_error_boundary_active__) return;
  window.__elora_error_boundary_active__ = true;

  // 1. Subtle, Non-blocking Asset Notice Banner
  var degradedToastShown = false;
  function showAssetDegradedNotice() {
    if (degradedToastShown) return;
    degradedToastShown = true;
    try {
      if (document.getElementById('__elora_asset_notice__')) return;
      var notice = document.createElement('div');
      notice.id = '__elora_asset_notice__';
      notice.setAttribute('style', 'position:fixed;bottom:12px;left:50%;transform:translateX(-50%);background:rgba(15,23,42,0.92);backdrop-filter:blur(6px);color:#94a3b8;font-family:system-ui,-apple-system,sans-serif;font-size:11px;font-weight:500;padding:6px 14px;border-radius:9999px;border:1px solid rgba(148,163,184,0.25);box-shadow:0 4px 12px rgba(0,0,0,0.3);z-index:999999;pointer-events:none;transition:opacity 0.6s ease;display:flex;align-items:center;gap:6px;');
      notice.innerHTML = '<span style="color:#f59e0b;font-size:13px;line-height:1;">●</span> <span>Some visuals couldn\\'t load, but the game is still playable.</span>';
      if (document.body) {
        document.body.appendChild(notice);
      } else {
        document.addEventListener('DOMContentLoaded', function() { document.body && document.body.appendChild(notice); });
      }
      setTimeout(function() {
        if (notice && notice.parentNode) {
          notice.style.opacity = '0';
          setTimeout(function() { notice.parentNode && notice.parentNode.removeChild(notice); }, 600);
        }
      }, 4500);
    } catch(e) {}
  }
  window.__eloraShowAssetDegradedNotice = showAssetDegradedNotice;

  // 2. Safe Image State Verification
  function isImageValid(img) {
    if (!img) return false;
    if (img.__elora_broken__) return false;
    // HTMLImageElement
    if (typeof HTMLImageElement !== 'undefined' && img instanceof HTMLImageElement) {
      if (!img.complete) return false;
      if (img.naturalWidth === 0 || img.naturalHeight === 0) return false;
      return true;
    }
    // SVGImageElement
    if (typeof SVGImageElement !== 'undefined' && img instanceof SVGImageElement) {
      return true;
    }
    // Canvas / Video / ImageBitmap / OffscreenCanvas
    if (typeof HTMLCanvasElement !== 'undefined' && img instanceof HTMLCanvasElement) {
      return img.width > 0 && img.height > 0;
    }
    if (typeof HTMLVideoElement !== 'undefined' && img instanceof HTMLVideoElement) {
      return img.readyState >= 2 && img.videoWidth > 0;
    }
    if (typeof ImageBitmap !== 'undefined' && img instanceof ImageBitmap) {
      return img.width > 0 && img.height > 0;
    }
    if (typeof OffscreenCanvas !== 'undefined' && img instanceof OffscreenCanvas) {
      return img.width > 0 && img.height > 0;
    }
    // Duck-typing check
    if (typeof img === 'object') {
      if (img.complete !== undefined && !img.complete) return false;
      if (img.naturalWidth !== undefined && img.naturalWidth === 0) return false;
      if (img.naturalHeight !== undefined && img.naturalHeight === 0) return false;
    }
    return true;
  }
  window.__eloraIsImageValid = isImageValid;

  // 3. Fallback Placeholder Drawing
  function renderFallbackShape(ctx, args) {
    try {
      var dx, dy, dw, dh;
      if (args.length === 2) {
        dx = args[0]; dy = args[1]; dw = 32; dh = 32;
      } else if (args.length === 4) {
        dx = args[0]; dy = args[1]; dw = args[2]; dh = args[3];
      } else if (args.length >= 8) {
        dx = args[4]; dy = args[5]; dw = args[6]; dh = args[7];
      }
      if (typeof dx === 'number' && typeof dy === 'number' && typeof dw === 'number' && typeof dh === 'number' && dw > 0 && dh > 0) {
        ctx.save();
        ctx.fillStyle = 'rgba(100, 116, 139, 0.15)';
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
        ctx.lineWidth = 1;
        if (typeof ctx.setLineDash === 'function') ctx.setLineDash([3, 3]);
        ctx.beginPath();
        if (typeof ctx.roundRect === 'function') {
          ctx.roundRect(dx, dy, dw, dh, 4);
        } else {
          ctx.rect(dx, dy, dw, dh);
        }
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    } catch(e) {}
  }

  // 4. Global safeDrawImage Helper
  window.safeDrawImage = function(ctx, image) {
    if (!ctx || typeof ctx.drawImage !== 'function') return false;
    var rest = Array.prototype.slice.call(arguments, 2);
    if (!isImageValid(image)) {
      if (image && image.__elora_broken__) showAssetDegradedNotice();
      renderFallbackShape(ctx, rest);
      return false;
    }
    try {
      ctx.drawImage.apply(ctx, [image].concat(rest));
      return true;
    } catch (err) {
      var msg = (err && err.message) ? String(err.message) : String(err || '');
      if (err && (err.name === 'InvalidStateError' || msg.includes('broken') || msg.includes('HTMLImageElement') || msg.includes('state'))) {
        showAssetDegradedNotice();
        renderFallbackShape(ctx, rest);
        return false;
      }
      throw err;
    }
  };

  // 5. Global safeLoadImage Helper
  window.safeLoadImage = function(src, onComplete) {
    var img = new Image();
    var finished = false;
    function notify(ok) {
      if (finished) return;
      finished = true;
      if (typeof onComplete === 'function') {
        try { onComplete(ok ? img : null, img); } catch(e) {}
      }
    }
    img.onload = function() { notify(true); };
    img.onerror = function() {
      img.__elora_broken__ = true;
      showAssetDegradedNotice();
      notify(false);
    };
    setTimeout(function() {
      if (!finished) notify(false);
    }, 4000);
    try {
      img.src = src;
    } catch(e) {
      notify(false);
    }
    return img;
  };

  // 6. Hardened CanvasRenderingContext2D.prototype.drawImage
  if (typeof CanvasRenderingContext2D !== 'undefined' && CanvasRenderingContext2D.prototype && !CanvasRenderingContext2D.prototype.__elora_hardened__) {
    var _nativeDrawImage = CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.drawImage = function(image) {
      var rest = Array.prototype.slice.call(arguments, 1);
      if (!isImageValid(image)) {
        if (image && image.__elora_broken__) showAssetDegradedNotice();
        renderFallbackShape(this, rest);
        return;
      }
      try {
        return _nativeDrawImage.apply(this, arguments);
      } catch (err) {
        var msg = (err && err.message) ? String(err.message) : String(err || '');
        if (err && (err.name === 'InvalidStateError' || msg.includes('broken') || msg.includes('HTMLImageElement') || msg.includes('state'))) {
          showAssetDegradedNotice();
          renderFallbackShape(this, rest);
          return;
        }
        // Genuine runtime error (e.g. non-finite math coordinate or invalid args) - rethrow
        throw err;
      }
    };
    CanvasRenderingContext2D.prototype.__elora_hardened__ = true;
    CanvasRenderingContext2D.prototype.__elora_native_drawImage__ = _nativeDrawImage;
  }

  // 7. Hardened OffscreenCanvasRenderingContext2D.prototype.drawImage
  if (typeof OffscreenCanvasRenderingContext2D !== 'undefined' && OffscreenCanvasRenderingContext2D.prototype && !OffscreenCanvasRenderingContext2D.prototype.__elora_hardened__) {
    var _nativeOffscreenDraw = OffscreenCanvasRenderingContext2D.prototype.drawImage;
    OffscreenCanvasRenderingContext2D.prototype.drawImage = function(image) {
      var rest = Array.prototype.slice.call(arguments, 1);
      if (!isImageValid(image)) {
        if (image && image.__elora_broken__) showAssetDegradedNotice();
        renderFallbackShape(this, rest);
        return;
      }
      try {
        return _nativeOffscreenDraw.apply(this, arguments);
      } catch (err) {
        var msg = (err && err.message) ? String(err.message) : String(err || '');
        if (err && (err.name === 'InvalidStateError' || msg.includes('broken') || msg.includes('HTMLImageElement') || msg.includes('state'))) {
          showAssetDegradedNotice();
          renderFallbackShape(this, rest);
          return;
        }
        throw err;
      }
    };
    OffscreenCanvasRenderingContext2D.prototype.__elora_hardened__ = true;
    OffscreenCanvasRenderingContext2D.prototype.__elora_native_drawImage__ = _nativeOffscreenDraw;
  }

  window.__eloraRestoreCanvas = function() {
    if (typeof CanvasRenderingContext2D !== 'undefined' && CanvasRenderingContext2D.prototype && CanvasRenderingContext2D.prototype.__elora_native_drawImage__) {
      CanvasRenderingContext2D.prototype.drawImage = CanvasRenderingContext2D.prototype.__elora_native_drawImage__;
      delete CanvasRenderingContext2D.prototype.__elora_hardened__;
      delete CanvasRenderingContext2D.prototype.__elora_native_drawImage__;
    }
    if (typeof OffscreenCanvasRenderingContext2D !== 'undefined' && OffscreenCanvasRenderingContext2D.prototype && OffscreenCanvasRenderingContext2D.prototype.__elora_native_drawImage__) {
      OffscreenCanvasRenderingContext2D.prototype.drawImage = OffscreenCanvasRenderingContext2D.prototype.__elora_native_drawImage__;
      delete OffscreenCanvasRenderingContext2D.prototype.__elora_hardened__;
      delete OffscreenCanvasRenderingContext2D.prototype.__elora_native_drawImage__;
    }
  };

  // 8. Intercept Image constructor & createElement('img') to track failure state quietly
  if (typeof Image !== 'undefined') {
    var _NativeImage = window.Image;
    window.Image = function(width, height) {
      var img = new _NativeImage(width, height);
      img.addEventListener('error', function() {
        img.__elora_broken__ = true;
        showAssetDegradedNotice();
      }, { passive: true });
      return img;
    };
    window.Image.prototype = _NativeImage.prototype;
  }

  // 9. Error Classification & Non-Destructive Boundary
  function isAssetError(msg, url, error) {
    var text = ((msg || '') + ' ' + (url || '') + ' ' + (error && error.message ? error.message : '') + ' ' + (error && error.stack ? error.stack : '')).toLowerCase();
    return (
      text.includes('drawimage') ||
      text.includes('htmlimageelement') ||
      text.includes('broken') ||
      text.includes('invalidstateerror') ||
      text.includes('failed to load resource') ||
      text.includes('net::err_') ||
      text.includes('404') ||
      text.includes('image load') ||
      text.includes('img')
    );
  }

  window.addEventListener('error', function(e) {
    if (e && e.target && (e.target.tagName === 'IMG' || e.target.tagName === 'LINK')) {
      showAssetDegradedNotice();
    }
  }, true);

  window.onerror = function(msg, url, lineNo, columnNo, error) {
    if (isAssetError(msg, url, error)) {
      console.warn('[Elora Simulation] Recoverable asset runtime error suppressed:', msg);
      showAssetDegradedNotice();
      return true;
    }

    document.body.innerHTML = \`
      <div style="display:flex;flex-direction:column;align-items:center;justify-content:center;height:100vh;background:#0f172a;color:#f1f5f9;font-family:system-ui,sans-serif;text-align:center;padding:2rem;">
        <div style="background:rgba(239,68,68,0.1);border:1px solid rgba(239,68,68,0.2);padding:1.5rem;border-radius:1rem;max-width:400px;width:100%;">
          <svg style="width:32px;height:32px;color:#ef4444;margin:0 auto 1rem;" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"/>
          </svg>
          <h3 style="font-size:1.125rem;font-weight:600;margin-bottom:0.5rem;color:#f87171;">AI Simulation compiling error...</h3>
          <p style="font-size:0.875rem;color:#94a3b8;margin-bottom:1rem;">Requesting tweak. The simulation encountered a runtime logic error.</p>
          <div style="font-size:0.75rem;color:#64748b;background:#1e293b;padding:0.5rem;border-radius:0.5rem;overflow-x:auto;text-align:left;">\${msg}</div>
        </div>
      </div>
    \`;
    return false;
  };
})();
</script>
`;

  if (htmlCode.match(/<head\b[^>]*>/i)) {
      return htmlCode.replace(/(<head\b[^>]*>)/i, `$1\n${errorScript}`);
  } else if (htmlCode.match(/<html\b[^>]*>/i)) {
      return htmlCode.replace(/(<html\b[^>]*>)/i, `$1\n${errorScript}`);
  } else {
      return errorScript + htmlCode;
  }
}

export const injectCanvasHardening = injectErrorBoundary;


/**
 * Extracts structured JSON questions from response text, with raw array fallback.
 */
export function extractQuestions(text: string): ParsedQuestion[] {
  if (!text) return [];

  let jsonRaw: string | null = null;

  // 1. Try explicit ```json block
  const jsonBlockRegex = /```json\s*([\s\S]*?)(?:```|$)/i;
  const jsonMatch = text.match(jsonBlockRegex);

  if (jsonMatch && jsonMatch[1]) {
    jsonRaw = jsonMatch[1].trim();
  } else {
    // 2. Fallback: Search for raw JSON array [...] anywhere in the string
    const rawArrayRegex = /\[\s*\{[\s\S]*\}\s*\]/;
    const rawMatch = text.match(rawArrayRegex);
    if (rawMatch) {
      jsonRaw = rawMatch[0].trim();
    }
  }

  if (!jsonRaw) return [];

  try {
    const parsed = JSON.parse(jsonRaw);
    if (Array.isArray(parsed)) {
      return parsed.map((q: any, idx: number) => {
        const id = q?.id ? String(q.id) : `q-stream-${idx}-${(q?.questionText ? String(q.questionText) : '').slice(0, 8)}`;
        const questionText = q?.questionText || q?.question || q?.prompt || q?.text || 'Untitled Question';
        const type = q?.type || 'multiple_choice';
        const options = Array.isArray(q?.options)
          ? q.options.map((opt: any) => (typeof opt === 'string' ? opt : opt?.text || opt?.value || String(opt || ''))).filter((o: string) => o.trim().length > 0)
          : [];
        const correctAnswer = typeof q?.correctAnswer === 'string' ? q.correctAnswer : (typeof q?.answer === 'string' ? q.answer : '');
        const reasoning = typeof q?.reasoning === 'string' ? q.reasoning : (typeof q?.explanation === 'string' ? q.explanation : '');
        const points = typeof q?.points === 'number' && Number.isFinite(q.points) ? q.points : 10;
        return {
          id,
          questionText: typeof questionText === 'string' ? questionText : String(questionText),
          type: type === 'open_ended' || type === 'short_answer' ? type : 'multiple_choice',
          options,
          correctAnswer,
          reasoning,
          points,
        };
      });
    }
  } catch (_err) {
    // Partial JSON during streaming; fail silently until full chunk arrives
  }

  return [];
}

/**
 * Strips code and JSON blocks, leaving clean conversational text for Copilot chat.
 */
export function sanitizeCopilotText(text: string): string {
  if (!text) return '';

  let processText = text;
  
  // Isolate preamble by stripping out any text that appears after the primary code/json blocks
  const firstBlockMatch = text.match(/```(?:artifact|html|json)/i) || text.match(/\[\s*\{/);
  if (firstBlockMatch && firstBlockMatch.index !== undefined) {
      processText = text.substring(0, firstBlockMatch.index);
  }

  let clean = processText
    .replace(/```(?:artifact|html)[\s\S]*?(?:```|$)/gi, '')
    .replace(/```json[\s\S]*?(?:```|$)/gi, '')
    .replace(/\[\s*\{[\s\S]*\}\s*\]/g, '')
    .trim();

  // Strip trailing partial markdown block syntax that might be actively streaming in
  clean = clean.replace(/(?:^|\n)`{1,3}[a-z]*$/i, '').trim();

  if (!clean) {
    return '⚡ Here is your generated assignment and interactive simulation!';
  }

  return clean;
}

/**
 * Master parser function to be invoked on every SSE stream chunk / completion event.
 */
export function parseStudioStreamChunk(fullStreamText: string): StreamParseResult {
  const artifactCode = extractArtifact(fullStreamText);
  const questions = extractQuestions(fullStreamText);
  const cleanChatText = sanitizeCopilotText(fullStreamText);

  return {
    artifactCode,
    questions,
    cleanChatText,
  };
}

export const injectLoopProtectors = (htmlCode: string): string => {
  const loopProtectorPreamble = `<script id="__elora_loop_protector__">
(function() {
  if (window.__checkLoop) return;
  window.__loopRegistry = {};
  if (typeof window.requestAnimationFrame === 'function') {
    var _origRAF = window.requestAnimationFrame;
    window.requestAnimationFrame = function(cb) {
      return _origRAF.call(window, function(timestamp) {
        window.__loopRegistry = {};
        return cb(timestamp);
      });
    };
  }
  if (typeof window.webkitRequestAnimationFrame === 'function') {
    var _origWRAF = window.webkitRequestAnimationFrame;
    window.webkitRequestAnimationFrame = function(cb) {
      return _origWRAF.call(window, function(timestamp) {
        window.__loopRegistry = {};
        return cb(timestamp);
      });
    };
  }
  window.__checkLoop = function(id) {
    var now = Date.now();
    if (!window.__loopRegistry[id] || (now - window.__loopRegistry[id].last > 50)) {
      window.__loopRegistry[id] = { start: now, last: now };
    } else {
      window.__loopRegistry[id].last = now;
    }
    if (now - window.__loopRegistry[id].start > 2000) {
      throw new Error("Infinite loop detected in AI code.");
    }
  };
})();
</script>`;

  let protectedCode = htmlCode;
  if (!protectedCode.includes('__elora_loop_protector__')) {
    if (protectedCode.match(/<head>/i)) {
      protectedCode = protectedCode.replace(/(<head>)/i, `$1\n${loopProtectorPreamble}`);
    } else if (protectedCode.match(/<html>/i)) {
      protectedCode = protectedCode.replace(/(<html>)/i, `$1\n${loopProtectorPreamble}`);
    } else if (protectedCode.match(/<script/i)) {
      protectedCode = protectedCode.replace(/(<script\b[^>]*>)/i, `${loopProtectorPreamble}\n$1`);
    } else {
      protectedCode = loopProtectorPreamble + protectedCode;
    }
  }

  let loopId = 0;
  protectedCode = protectedCode.replace(
    /(while\s*\([^)]*\)\s*\{|for\s*\([^)]*\)\s*\{)/g,
    (match) => {
      loopId++;
      return `${match}\n window.__checkLoop && window.__checkLoop(${loopId});\n`;
    }
  );
  return protectedCode;
};
