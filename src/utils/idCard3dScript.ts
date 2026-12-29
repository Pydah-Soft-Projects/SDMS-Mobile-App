/**
 * Injects a 3D interactive swipe-to-flip stage into the student ID card WebView.
 * Shows only the front side initially and flips smoothly in 3D on horizontal swipe or tap.
 */
export const ISOLATE_3D_ID_CARD_JS = `
  (function() {
    try {
      var style = document.getElementById('campo-mobile-id-card-style');
      if (!style) {
        style = document.createElement('style');
        style.id = 'campo-mobile-id-card-style';
        style.innerHTML = [
          'aside, nav, header, footer, .print\\\\:hidden { display: none !important; }',
          '[role="dialog"], [aria-modal="true"], .swal2-container, [data-hot-toast], .fixed.inset-0, div[style*="z-index: 50"], div[style*="z-index: 999"] { display: none !important; }',
          'html, body { background: #F4F7FB !important; margin: 0 !important; padding: 0 !important; overflow: hidden !important; height: 100% !important; touch-action: pan-y; user-select: none; -webkit-user-select: none; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }',
          '.campo-card-stage { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 14px; padding: 12px 12px 18px; background: radial-gradient(circle at 50% 30%, #FFFFFF 0%, #EDF2F9 100%); height: 100vh; width: 100vw; box-sizing: border-box; overflow: hidden; touch-action: none; }',
          '.campo-zoom-wrap { display: flex; align-items: center; justify-content: center; transform-origin: center center; transition: transform 0.25s cubic-bezier(0.22, 1, 0.36, 1); will-change: transform; }',
          '.campo-zoom-wrap.zooming { transition: none !important; }',
          '.campo-perspective { perspective: 1400px; -webkit-perspective: 1400px; display: flex; align-items: center; justify-content: center; }',
          '.campo-card-3d { position: relative; transform-style: preserve-3d; -webkit-transform-style: preserve-3d; transition: transform 0.65s cubic-bezier(0.22, 1, 0.36, 1); will-change: transform; cursor: grab; }',
          '.campo-card-3d.dragging { transition: none !important; cursor: grabbing; }',
          '.campo-face { backface-visibility: hidden; -webkit-backface-visibility: hidden; border-radius: 18px; overflow: hidden; box-shadow: 0 18px 42px rgba(11,30,54,0.18), 0 4px 12px rgba(11,30,54,0.08); }',
          '.campo-face-front { position: relative; transform: rotateY(0deg); -webkit-transform: rotateY(0deg); z-index: 2; }',
          '.campo-face-back { position: absolute; top: 0; left: 0; width: 100%; height: 100%; transform: rotateY(180deg); -webkit-transform: rotateY(180deg); z-index: 1; }',
          '.campo-face .id-card-print-front, .campo-face .id-card-print-back { margin: 0 !important; box-shadow: none !important; }',
          '.campo-controls { display: flex; flex-direction: column; align-items: center; gap: 8px; }',
          '.campo-dots { display: flex; align-items: center; gap: 8px; }',
          '.campo-dot { height: 7px; border-radius: 999px; transition: all 0.25s ease; background: #CBD5E1; width: 7px; }',
          '.campo-dot.active { width: 22px; background: #0D9488; }',
          '.campo-hint { font-size: 11.5px; color: #64748B; font-weight: 500; }'
        ].join(' ');
        (document.head || document.documentElement).appendChild(style);
      }

      var tries = 0;
      function setup3DStage() {
        var front = document.querySelector('.id-card-print-front');
        var back = document.querySelector('.id-card-print-back');
        if (front || back) {
          if (document.getElementById('campo-card-stage')) {
            if (window.ReactNativeWebView) {
              window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'cards_ready' }));
            }
            return;
          }

          var stage = document.createElement('div');
          stage.id = 'campo-card-stage';
          stage.className = 'campo-card-stage';

          var zoomWrap = document.createElement('div');
          zoomWrap.className = 'campo-zoom-wrap';

          var perspective = document.createElement('div');
          perspective.className = 'campo-perspective';

          var card3d = document.createElement('div');
          card3d.className = 'campo-card-3d';

          var frontFace = document.createElement('div');
          frontFace.className = 'campo-face campo-face-front';
          if (front) frontFace.appendChild(front.cloneNode(true));

          var backFace = document.createElement('div');
          backFace.className = 'campo-face campo-face-back';
          if (back) backFace.appendChild(back.cloneNode(true));

          card3d.appendChild(frontFace);
          if (back) card3d.appendChild(backFace);
          perspective.appendChild(card3d);
          zoomWrap.appendChild(perspective);
          stage.appendChild(zoomWrap);

          var controls = document.createElement('div');
          controls.className = 'campo-controls';

          var dots = document.createElement('div');
          dots.className = 'campo-dots';
          var dotFront = document.createElement('div');
          dotFront.className = 'campo-dot active';
          var dotBack = document.createElement('div');
          dotBack.className = 'campo-dot';
          if (back) {
            dots.appendChild(dotFront);
            dots.appendChild(dotBack);
            controls.appendChild(dots);
          }

          var hint = document.createElement('div');
          hint.className = 'campo-hint';
          hint.textContent = back
            ? 'Swipe to flip • Pinch or double-tap to zoom'
            : 'Pinch or double-tap to zoom';
          controls.appendChild(hint);
          stage.appendChild(controls);

          document.body.innerHTML = '';
          document.body.appendChild(stage);

          // Enlarge or scale card to fit the screen size cleanly
          function fitCardToScreen() {
            var rect = frontFace.getBoundingClientRect();
            var maxW = window.innerWidth - 28;
            var maxH = window.innerHeight - 96;
            if (rect.width > 0 && rect.height > 0) {
              var s = Math.min(maxW / rect.width, maxH / rect.height);
              perspective.style.transform = 'scale(' + s.toFixed(3) + ')';
              var extraH = rect.height * (s - 1);
              perspective.style.marginTop = (extraH / 2).toFixed(1) + 'px';
              perspective.style.marginBottom = (extraH / 2).toFixed(1) + 'px';
            }
          }
          requestAnimationFrame(fitCardToScreen);
          setTimeout(fitCardToScreen, 120);

          var currentAngle = 0;
          var isFlipped = false;
          var zoomScale = 1;
          var panX = 0;
          var panY = 0;

          function syncUi() {
            isFlipped = Math.abs(Math.round(currentAngle / 180)) % 2 === 1;
            dotFront.className = 'campo-dot' + (isFlipped ? '' : ' active');
            dotBack.className = 'campo-dot' + (isFlipped ? ' active' : '');
          }

          if (back) {
            dotFront.addEventListener('click', function() {
              if (isFlipped) {
                currentAngle = Math.round(currentAngle / 360) * 360;
                setAngle(currentAngle, true);
                syncUi();
              }
            });
            dotBack.addEventListener('click', function() {
              if (!isFlipped) {
                currentAngle = Math.round(currentAngle / 360) * 360 + 180;
                setAngle(currentAngle, true);
                syncUi();
              }
            });
          }

          function applyZoom(animate) {
            if (!animate) zoomWrap.classList.add('zooming');
            else zoomWrap.classList.remove('zooming');
            if (zoomScale <= 1.02) {
              zoomScale = 1;
              panX = 0;
              panY = 0;
            }
            zoomWrap.style.transform = 'translate3d(' + panX + 'px, ' + panY + 'px, 0) scale(' + zoomScale + ')';
          }

          function setAngle(angle, animate) {
            if (!animate) card3d.classList.add('dragging');
            else card3d.classList.remove('dragging');
            card3d.style.transform = 'rotateY(' + angle + 'deg)';
          }

          var startX = 0;
          var startY = 0;
          var deltaX = 0;
          var startPanX = 0;
          var startPanY = 0;
          var isTracking = false;
          var isPinching = false;
          var pinchStartDist = 0;
          var pinchStartScale = 1;
          var lastTapTime = 0;

          function getTouchDist(t1, t2) {
            var dx = t1.clientX - t2.clientX;
            var dy = t1.clientY - t2.clientY;
            return Math.sqrt(dx * dx + dy * dy);
          }

          stage.addEventListener('touchstart', function(e) {
            if (!e.touches) return;
            if (e.touches.length === 2) {
              isPinching = true;
              isTracking = false;
              pinchStartDist = getTouchDist(e.touches[0], e.touches[1]);
              pinchStartScale = zoomScale;
              return;
            }
            if (e.touches.length === 1) {
              var now = Date.now();
              if (now - lastTapTime < 280) {
                lastTapTime = 0;
                zoomScale = zoomScale > 1.1 ? 1 : 1.85;
                if (zoomScale === 1) {
                  panX = 0;
                  panY = 0;
                }
                applyZoom(true);
                return;
              }
              lastTapTime = now;

              startX = e.touches[0].clientX;
              startY = e.touches[0].clientY;
              startPanX = panX;
              startPanY = panY;
              deltaX = 0;
              isTracking = true;
            }
          }, { passive: true });

          stage.addEventListener('touchmove', function(e) {
            if (!e.touches) return;
            if (isPinching && e.touches.length === 2) {
              if (e.cancelable) e.preventDefault();
              var dist = getTouchDist(e.touches[0], e.touches[1]);
              if (pinchStartDist > 0) {
                zoomScale = Math.max(1, Math.min(2.6, pinchStartScale * (dist / pinchStartDist)));
                applyZoom(false);
              }
              return;
            }
            if (!isTracking || e.touches.length !== 1) return;
            deltaX = e.touches[0].clientX - startX;
            var dy = e.touches[0].clientY - startY;

            if (zoomScale > 1.05) {
              if (e.cancelable) e.preventDefault();
              var maxPan = 140 * (zoomScale - 1);
              panX = Math.max(-maxPan, Math.min(maxPan, startPanX + deltaX));
              panY = Math.max(-maxPan, Math.min(maxPan, startPanY + dy));
              applyZoom(false);
            } else if (back && Math.abs(deltaX) > Math.abs(dy)) {
              if (e.cancelable) e.preventDefault();
              var dragAngle = currentAngle + Math.max(-165, Math.min(165, deltaX * 0.6));
              setAngle(dragAngle, false);
            }
          }, { passive: false });

          stage.addEventListener('touchend', function(e) {
            if (isPinching && (!e.touches || e.touches.length < 2)) {
              isPinching = false;
              applyZoom(true);
              return;
            }
            if (!isTracking) return;
            isTracking = false;
            if (zoomScale <= 1.05 && back) {
              if (deltaX < -28) {
                currentAngle -= 180;
              } else if (deltaX > 28) {
                currentAngle += 180;
              }
              setAngle(currentAngle, true);
              syncUi();
            } else if (zoomScale > 1.05) {
              applyZoom(true);
            }
          });

          if (window.ReactNativeWebView) {
            window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'cards_ready' }));
          }
          return;
        }

        tries += 1;
        if (tries < 40) {
          setTimeout(setup3DStage, 200);
        } else if (window.ReactNativeWebView) {
          window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'cards_ready' }));
        }
      }
      setup3DStage();
    } catch (e) {}
  })();
  true;
`;
