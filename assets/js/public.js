/**
 * Org Charts — Unified DIV Boxes + Real-Time Vector SVG Connectors (Desktop & Mobile) (v2.3.0).
 * Features: Shadow DOM isolation, collapse/expand with reflow, accent-insensitive search,
 * native SVG / 2x PNG / vector PDF-print export (zero external deps), keyboard & screen-reader a11y.
 */
(function () {
    'use strict';

    var SVG_NS = 'http://www.w3.org/2000/svg';
    var MOBILE_BP = 768;
    var instances = [];

    var CFG = {
        padX: 24,
        padY: 24,
        boxW: 152,
        staffW: 112,
        vertChildW: 210,
        hGap: 18,
        vGap: 36,
        staffGapX: 18,
        staffGapY: 8,
        vertGapY: 10,
        vertIndentX: 24,
        mobileIndentX: 22,
        mobileGapY: 10,
        mobilePadX: 12,
        mobilePadY: 12
    };

    var DEFAULT_I18N = {
        regionLabel: 'Organograma',
        searchLabel: 'Buscar no organograma...',
        searchClear: 'Limpar busca',
        prevMatch: 'Resultado anterior',
        nextMatch: 'Próximo resultado',
        noMatches: 'Nenhum resultado',
        expandAll: 'Expandir tudo',
        collapseAll: 'Recolher',
        exportPng: 'PNG',
        exportSvg: 'SVG',
        printPdf: 'Imprimir / PDF',
        fullscreen: 'Tela cheia',
        exitFullscreen: 'Sair da tela cheia',
        viewChartMobile: 'Visualizar organograma',
        closeViewMobile: 'Fechar visualização',
        expandBranch: 'Expandir subunidades',
        collapseBranch: 'Recolher subunidades',
        versionPrefix: 'Versão',
        effectiveFrom: 'Vigente desde',
        levelLabel: 'Nível',
        collapsedInfo: 'recolhido',
        srTreeTitle: 'Estrutura textual do organograma'
    };

    function stripHtml(html) {
        if (!html) {
            return '';
        }
        var tmp = document.createElement('div');
        tmp.innerHTML = String(html);
        return (tmp.textContent || tmp.innerText || '').replace(/\s+/g, ' ').trim();
    }

    function normalizeSearch(str) {
        var s = String(str || '').toLowerCase();
        if (s.normalize) {
            s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        }
        return s.trim();
    }

    function escapeXml(str) {
        return String(str || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&apos;');
    }

    function slugifyFilename(title) {
        var base = normalizeSearch(title || 'organograma')
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-+|-+$/g, '');
        return base || 'organograma';
    }

    function formatIsoDate(iso) {
        if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
            return iso || '';
        }
        var parts = iso.split('-');
        return parts[2] + '/' + parts[1] + '/' + parts[0];
    }

    function parseNodes(rawTree) {
        var flat = [];
        var counter = 0;

        function walk(list, parentNode, level, prefix) {
            if (!Array.isArray(list)) {
                return [];
            }
            var items = [];
            list.forEach(function (raw, idx) {
                if (!raw || typeof raw !== 'object') {
                    return;
                }
                var id = 'n_' + (++counter);
                var pathKey = prefix ? (prefix + '.' + idx) : String(idx);
                var role = raw.node_role || 'standard';
                var dir = raw.children_dir || 'horizontal';
                var plainTop = stripHtml(raw.top_title || '');
                var plainTitle = stripHtml(raw.title || '');
                var plainSub = stripHtml(raw.subtitle || '');

                var item = {
                    id: id,
                    pathKey: pathKey,
                    parentId: parentNode ? parentNode.id : null,
                    parent: parentNode || null,
                    level: level,
                    raw: raw,
                    role: role,
                    dir: dir,
                    plainTop: plainTop,
                    plainTitle: plainTitle,
                    plainSub: plainSub,
                    searchText: normalizeSearch([plainTop, plainTitle, plainSub].join(' ')),
                    staffLeft: [],
                    staffRight: [],
                    children: [],
                    allChildrenCount: 0,
                    descendantCount: 0,
                    el: null,
                    w: 0,
                    h: 0,
                    x: 0,
                    y: 0,
                    subW: 0,
                    subH: 0
                };
                flat.push(item);
                items.push(item);

                if (Array.isArray(raw.children) && raw.children.length) {
                    var subItems = walk(raw.children, item, level + 1, pathKey);
                    subItems.forEach(function (child) {
                        if (child.role === 'staff-left') {
                            item.staffLeft.push(child);
                        } else if (child.role === 'staff-right') {
                            item.staffRight.push(child);
                        } else {
                            item.children.push(child);
                        }
                        item.allChildrenCount++;
                        item.descendantCount += 1 + child.descendantCount;
                    });
                }
            });
            return items;
        }

        var roots = walk(rawTree, null, 0, '');
        return { roots: roots, flat: flat };
    }

    function isSafeUrl(url) {
        if (!url || typeof url !== 'string') {
            return false;
        }
        var trimmed = url.trim();
        if (!trimmed) {
            return false;
        }
        return /^(https?:\/\/|\/|#|\?|mailto:|tel:)/i.test(trimmed);
    }

    function isNodeCollapsed(inst, node) {
        if (inst.interactive || !inst.config.collapse || node.allChildrenCount === 0) {
            return false;
        }
        return Boolean(inst.collapsed[node.pathKey]);
    }

    function activeStaffLeft(inst, node) {
        return isNodeCollapsed(inst, node) ? [] : node.staffLeft;
    }

    function activeStaffRight(inst, node) {
        return isNodeCollapsed(inst, node) ? [] : node.staffRight;
    }

    function activeChildren(inst, node) {
        return isNodeCollapsed(inst, node) ? [] : node.children;
    }

    function activeAllKids(inst, node) {
        if (isNodeCollapsed(inst, node)) {
            return [];
        }
        return [].concat(node.staffLeft, node.staffRight, node.children);
    }

    function collectVisible(inst, roots) {
        var visible = [];
        function visit(node) {
            visible.push(node);
            if (!isNodeCollapsed(inst, node)) {
                node.staffLeft.forEach(visit);
                node.staffRight.forEach(visit);
                node.children.forEach(visit);
            }
        }
        roots.forEach(visit);
        return visible;
    }

    function toggleCollapse(inst, pathKey) {
        if (inst.collapsed[pathKey]) {
            delete inst.collapsed[pathKey];
        } else {
            inst.collapsed[pathKey] = true;
        }
        renderInstance(inst);
        if (inst.searchQuery) {
            applySearchHighlights(inst, false);
        }
    }

    function buildAriaLabel(inst, node) {
        var t = inst.i18n;
        var parts = [];
        if (node.plainTop) {
            parts.push(node.plainTop);
        }
        if (node.plainTitle) {
            parts.push(node.plainTitle);
        }
        if (node.plainSub) {
            parts.push(node.plainSub);
        }
        var suffix = t.levelLabel + ' ' + (node.level + 1);
        if (isNodeCollapsed(inst, node)) {
            suffix += ', ' + t.collapsedInfo + ' (+' + node.descendantCount + ')';
        }
        return (parts.join(' — ') || t.regionLabel) + ' (' + suffix + ')';
    }

    function createBoxElement(inst, node) {
        var interactive = inst.interactive;
        var raw = node.raw;
        var hasUrl = isSafeUrl(raw.url);
        var useAnchor = hasUrl && !interactive;
        var box = document.createElement(useAnchor ? 'a' : 'div');
        box.className = 'wporgchart-box level-' + node.level;
        box.dataset.nodeId = node.id;
        box.dataset.pathKey = node.pathKey;

        if (!interactive) {
            box.setAttribute('tabindex', '0');
            box.setAttribute('aria-label', buildAriaLabel(inst, node));
            if (!useAnchor) {
                box.setAttribute('role', 'group');
            }
        }

        if (hasUrl) {
            box.classList.add('has-link');
            if (useAnchor) {
                box.href = raw.url.trim();
                if (raw.url_target === '_blank') {
                    box.target = '_blank';
                    box.rel = 'noopener noreferrer';
                }
            }
        }

        if (node.role !== 'standard') {
            box.classList.add('role-staff', 'role-' + node.role);
        }
        var shape = raw.box_shape || 'rounded';
        box.classList.add('shape-' + shape);

        var topStyle = raw.top_style || 'tab';
        if (raw.top_title) {
            box.classList.add('has-top', 'top-' + topStyle);
        }
        if (typeof raw.custom_x === 'number' && typeof raw.custom_y === 'number') {
            box.classList.add('is-custom-pos');
        }

        var canCollapse = !interactive && inst.config.collapse && node.allChildrenCount > 0;
        var collapsed = isNodeCollapsed(inst, node);
        if (canCollapse) {
            box.classList.add('is-collapsible');
            if (collapsed) {
                box.classList.add('is-collapsed');
            }
        }

        if (raw.top_title) {
            var topEl = document.createElement('div');
            topEl.className = 'wporgchart-box-top';
            topEl.style.backgroundColor = raw.top_bg_color || '#e69f00';
            topEl.innerHTML = raw.top_title;
            box.appendChild(topEl);
        }

        var body = document.createElement('div');
        body.className = 'wporgchart-box-body';
        body.style.backgroundColor = raw.bg_color || '#2271b1';
        body.style.color = raw.text_color || '#ffffff';

        if (raw.border_color) {
            box.classList.add('has-border');
            if (shape === 'square') {
                body.style.borderLeft = '4px solid ' + raw.border_color;
            } else {
                body.style.border = '1.5px solid ' + raw.border_color;
            }
        }

        if (raw.title) {
            var t = document.createElement('div');
            t.className = 'wporgchart-box-title';
            t.innerHTML = raw.title;
            body.appendChild(t);
        }
        if (raw.subtitle) {
            var s = document.createElement('div');
            s.className = 'wporgchart-box-subtitle';
            s.innerHTML = raw.subtitle;
            body.appendChild(s);
        }

        box.appendChild(body);

        if (canCollapse) {
            var toggleBtn = document.createElement('button');
            toggleBtn.type = 'button';
            toggleBtn.className = 'wporgchart-toggle';
            toggleBtn.textContent = collapsed ? ('+' + node.descendantCount) : '−';
            toggleBtn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
            toggleBtn.setAttribute(
                'aria-label',
                (collapsed ? inst.i18n.expandBranch : inst.i18n.collapseBranch) + ': ' + (node.plainTitle || node.id)
            );
            toggleBtn.addEventListener('click', function (e) {
                e.preventDefault();
                e.stopPropagation();
                toggleCollapse(inst, node.pathKey);
            });
            box.appendChild(toggleBtn);
        }

        if (!interactive) {
            box.addEventListener('keydown', function (e) {
                handleNodeKeydown(inst, node, e);
            });
        }

        node.el = box;
        return box;
    }

    function handleNodeKeydown(inst, node, e) {
        var key = e.key;
        if (key === ' ' && inst.config.collapse && node.allChildrenCount > 0) {
            e.preventDefault();
            toggleCollapse(inst, node.pathKey);
            var updated = findVisibleByPath(inst, node.pathKey);
            if (updated && updated.el) {
                updated.el.focus();
            }
            return;
        }

        var targetNode = null;
        if (key === 'ArrowDown') {
            var kids = activeAllKids(inst, node);
            if (kids.length) {
                targetNode = kids[0];
            }
        } else if (key === 'ArrowUp') {
            if (node.parent && node.parent.el) {
                targetNode = node.parent;
            }
        } else if (key === 'ArrowRight' || key === 'ArrowLeft') {
            var siblings = node.parent ? activeAllKids(inst, node.parent) : inst.roots;
            var pos = siblings.indexOf(node);
            if (pos !== -1) {
                var nextIdx = key === 'ArrowRight' ? pos + 1 : pos - 1;
                if (nextIdx >= 0 && nextIdx < siblings.length) {
                    targetNode = siblings[nextIdx];
                }
            }
        } else if (key === 'Home') {
            targetNode = inst.visibleFlat[0] || null;
        } else if (key === 'End') {
            targetNode = inst.visibleFlat[inst.visibleFlat.length - 1] || null;
        }

        if (targetNode && targetNode.el) {
            e.preventDefault();
            targetNode.el.focus();
        }
    }

    function findVisibleByPath(inst, pathKey) {
        for (var i = 0; i < inst.visibleFlat.length; i++) {
            if (inst.visibleFlat[i].pathKey === pathKey) {
                return inst.visibleFlat[i];
            }
        }
        return null;
    }

    function isMobileViewport(inst) {
        if (inst.interactive || isFullscreenActive(inst)) {
            return false;
        }
        return window.innerWidth <= MOBILE_BP;
    }

    /* ======================================================================
       DESKTOP LAYOUT & SVG CONNECTOR ENGINE
       ====================================================================== */

    function measureDesktopBoxes(inst, roots, visibleFlat) {
        visibleFlat.forEach(function (n) {
            n.el.classList.remove('in-vertical-list');
            n.el.style.minHeight = '';
            n.el.style.width = (n.role !== 'standard' ? CFG.staffW : CFG.boxW) + 'px';
            n.w = n.el.offsetWidth || CFG.boxW;
            n.h = n.el.offsetHeight || 54;
        });

        function equalizeRow(nodes) {
            if (!nodes.length) {
                return;
            }
            var maxH = 0;
            nodes.forEach(function (n) {
                if (n.h > maxH) {
                    maxH = n.h;
                }
            });
            nodes.forEach(function (n) {
                if (n.role === 'standard' && maxH > 0) {
                    n.el.style.minHeight = maxH + 'px';
                    n.h = n.el.offsetHeight || maxH;
                }
                var kids = activeChildren(inst, n);
                if (n.dir === 'horizontal' && kids.length > 1) {
                    equalizeRow(kids);
                } else {
                    kids.forEach(function (c) {
                        if (c.dir === 'horizontal') {
                            equalizeRow(activeChildren(inst, c));
                        }
                    });
                }
            });
        }

        equalizeRow(roots);
    }

    function computeDesktopSubtree(inst, node) {
        var sLeft = activeStaffLeft(inst, node);
        var sRight = activeStaffRight(inst, node);
        var kids = activeChildren(inst, node);

        var leftW = 0;
        var leftH = 0;
        sLeft.forEach(function (s, i) {
            computeDesktopSubtree(inst, s);
            if (s.w > leftW) {
                leftW = s.w;
            }
            leftH += s.h + (i > 0 ? CFG.staffGapY : 0);
        });

        var rightW = 0;
        var rightH = 0;
        sRight.forEach(function (s, i) {
            computeDesktopSubtree(inst, s);
            if (s.w > rightW) {
                rightW = s.w;
            }
            rightH += s.h + (i > 0 ? CFG.staffGapY : 0);
        });

        var halfBox = node.w / 2;
        var headLeftExtent = Math.max(halfBox, leftW > 0 ? (leftW + CFG.staffGapX) : 0);
        var headRightExtent = Math.max(halfBox, rightW > 0 ? (rightW + CFG.staffGapX) : 0);

        var maxStaffH = Math.max(leftH, rightH);
        var staffTopOffset = 14;
        var staffBottomClearance = 24;
        var trunkHeight = 0;
        if (maxStaffH > 0) {
            trunkHeight = Math.max(CFG.vGap, staffTopOffset + maxStaffH + staffBottomClearance);
        } else if (kids.length > 0) {
            trunkHeight = CFG.vGap;
        }

        var childrenLeftExtent = 0;
        var childrenRightExtent = 0;
        var childrenTotalH = 0;

        if (kids.length > 0) {
            if (node.dir === 'vertical') {
                var maxVertW = 0;
                kids.forEach(function (c, i) {
                    c.el.classList.add('in-vertical-list');
                    c.el.style.width = CFG.vertChildW + 'px';
                    c.w = c.el.offsetWidth || CFG.vertChildW;
                    c.h = c.el.offsetHeight || 40;
                    computeDesktopSubtree(inst, c);
                    var cFullW = c.leftExtent + c.rightExtent;
                    if (cFullW > maxVertW) {
                        maxVertW = cFullW;
                    }
                    childrenTotalH += c.subH + (i > 0 ? CFG.vertGapY : 0);
                });
                var vertTrunkOffsetFromLeft = 16;
                var vertChildLeftFromParentLeft = vertTrunkOffsetFromLeft + 18;
                childrenLeftExtent = Math.max(0, halfBox - vertTrunkOffsetFromLeft);
                childrenRightExtent = Math.max(0, (vertChildLeftFromParentLeft + maxVertW) - halfBox);
            } else {
                var totalRowW = 0;
                var maxChildSubH = 0;
                kids.forEach(function (c, i) {
                    computeDesktopSubtree(inst, c);
                    var cWidth = c.leftExtent + c.rightExtent;
                    totalRowW += cWidth + (i > 0 ? CFG.hGap : 0);
                    if (c.subH > maxChildSubH) {
                        maxChildSubH = c.subH;
                    }
                });
                childrenLeftExtent = totalRowW / 2;
                childrenRightExtent = totalRowW / 2;
                childrenTotalH = maxChildSubH;
            }
        }

        node.leftExtent = Math.max(headLeftExtent, childrenLeftExtent);
        node.rightExtent = Math.max(headRightExtent, childrenRightExtent);
        node.trunkHeight = trunkHeight;
        node.subW = node.leftExtent + node.rightExtent;
        node.subH = node.h + (kids.length > 0 ? (trunkHeight + childrenTotalH) : maxStaffH > 0 ? (maxStaffH + 16) : 0);
    }

    function placeDesktopNode(inst, node, centerX, topY) {
        var sLeft = activeStaffLeft(inst, node);
        var sRight = activeStaffRight(inst, node);
        var kids = activeChildren(inst, node);

        node.x = centerX - (node.w / 2);
        node.y = topY;

        var startStaffY = topY + node.h + 14;

        if (sRight.length > 0 || sLeft.length > 0) {
            var leftTotalH = 0;
            sLeft.forEach(function (s, i) {
                leftTotalH += s.h + (i > 0 ? CFG.staffGapY : 0);
            });

            var rightTotalH = 0;
            sRight.forEach(function (s, i) {
                rightTotalH += s.h + (i > 0 ? CFG.staffGapY : 0);
            });

            var maxStaffH = Math.max(leftTotalH, rightTotalH);
            var lY = Math.round(startStaffY + ((maxStaffH - leftTotalH) / 2));
            var rY = Math.round(startStaffY + ((maxStaffH - rightTotalH) / 2));

            sRight.forEach(function (s) {
                var sCenterX = centerX + CFG.staffGapX + (s.w / 2);
                placeDesktopNode(inst, s, sCenterX, rY);
                rY += s.h + CFG.staffGapY;
            });

            sLeft.forEach(function (s) {
                var sCenterX = centerX - CFG.staffGapX - (s.w / 2);
                placeDesktopNode(inst, s, sCenterX, lY);
                lY += s.h + CFG.staffGapY;
            });
        }

        if (kids.length > 0) {
            var childStartY = topY + node.h + node.trunkHeight;

            if (node.dir === 'vertical') {
                var vY = childStartY;
                var parentLeftX = centerX - (node.w / 2);
                var childLeftX = parentLeftX + 16 + 18;
                kids.forEach(function (c) {
                    var cCenterX = childLeftX + c.leftExtent;
                    placeDesktopNode(inst, c, cCenterX, vY);
                    vY += c.subH + CFG.vertGapY;
                });
            } else {
                var totalRowW = 0;
                kids.forEach(function (c, i) {
                    totalRowW += (c.leftExtent + c.rightExtent) + (i > 0 ? CFG.hGap : 0);
                });
                var cursorX = centerX - (totalRowW / 2);
                kids.forEach(function (c) {
                    var cCenterX = cursorX + c.leftExtent;
                    placeDesktopNode(inst, c, cCenterX, childStartY);
                    cursorX += (c.leftExtent + c.rightExtent) + CFG.hGap;
                });
            }
        }
    }

    function assignDesktopCoordinates(inst, roots, visibleFlat) {
        var curX = CFG.padX;
        roots.forEach(function (r, idx) {
            computeDesktopSubtree(inst, r);
            var centerX = curX + r.leftExtent;
            placeDesktopNode(inst, r, centerX, CFG.padY);
            curX += r.subW + (idx < roots.length - 1 ? CFG.hGap * 2 : 0);
        });

        visibleFlat.forEach(function (n) {
            if (typeof n.raw.custom_x === 'number' && typeof n.raw.custom_y === 'number') {
                n.x = n.raw.custom_x;
                n.y = n.raw.custom_y;
            }
            n.el.style.left = Math.round(n.x) + 'px';
            n.el.style.top = Math.round(n.y) + 'px';
        });
    }

    function renderDesktopSVG(inst, svgEl, roots) {
        while (svgEl.firstChild) {
            svgEl.removeChild(svgEl.firstChild);
        }

        function addPath(d) {
            var path = document.createElementNS(SVG_NS, 'path');
            path.setAttribute('d', d);
            svgEl.appendChild(path);
        }

        function drawForNode(parent) {
            var sLeft = activeStaffLeft(inst, parent);
            var sRight = activeStaffRight(inst, parent);
            var kids = activeChildren(inst, parent);

            var pCx = parent.x + (parent.w / 2);
            var pBottom = parent.y + parent.h;

            var trunkBottomY = pBottom;
            var hasSideStaff = sLeft.length > 0 || sRight.length > 0;

            if (sLeft.length > 0) {
                sLeft.forEach(function (s) {
                    var sRightX = s.x + s.w;
                    var sMidY = s.y + (s.h / 2);
                    var sBottom = s.y + s.h;
                    if (sBottom > trunkBottomY) {
                        trunkBottomY = sBottom;
                    }
                    addPath('M ' + sRightX + ' ' + sMidY + ' H ' + pCx);
                    drawForNode(s);
                });
            }

            if (sRight.length > 0) {
                sRight.forEach(function (s) {
                    var sLeftX = s.x;
                    var sMidY = s.y + (s.h / 2);
                    var sBottom = s.y + s.h;
                    if (sBottom > trunkBottomY) {
                        trunkBottomY = sBottom;
                    }
                    addPath('M ' + pCx + ' ' + sMidY + ' H ' + sLeftX);
                    drawForNode(s);
                });
            }

            if (hasSideStaff) {
                addPath('M ' + pCx + ' ' + pBottom + ' V ' + trunkBottomY);
            }

            if (kids.length > 0) {
                if (parent.dir === 'vertical') {
                    var vTrunkX = parent.x + 16;
                    var lastChild = kids[kids.length - 1];
                    var lastMidY = lastChild.y + (lastChild.h / 2);
                    var firstChildTop = kids[0].y;

                    if (hasSideStaff) {
                        var vBusY = (firstChildTop > trunkBottomY)
                            ? Math.round(trunkBottomY + ((firstChildTop - trunkBottomY) / 2))
                            : trunkBottomY;
                        addPath('M ' + pCx + ' ' + trunkBottomY + ' V ' + vBusY + ' H ' + vTrunkX + ' V ' + lastMidY);
                    } else {
                        addPath('M ' + vTrunkX + ' ' + trunkBottomY + ' V ' + lastMidY);
                    }

                    kids.forEach(function (c) {
                        var cLeft = c.x;
                        var cMidY = c.y + (c.h / 2);
                        addPath('M ' + vTrunkX + ' ' + cMidY + ' H ' + cLeft);
                        drawForNode(c);
                    });
                } else {
                    var minChildTop = Infinity;
                    kids.forEach(function (c) {
                        if (c.y < minChildTop) {
                            minChildTop = c.y;
                        }
                    });
                    var busY = Math.max(trunkBottomY + 12, trunkBottomY + ((minChildTop - trunkBottomY) / 2));

                    if (kids.length === 1) {
                        var only = kids[0];
                        var cCx = only.x + (only.w / 2);
                        if (Math.abs(pCx - cCx) < 1.5) {
                            addPath('M ' + pCx + ' ' + trunkBottomY + ' V ' + only.y);
                        } else {
                            addPath('M ' + pCx + ' ' + trunkBottomY + ' V ' + busY + ' H ' + cCx + ' V ' + only.y);
                        }
                        drawForNode(only);
                    } else {
                        addPath('M ' + pCx + ' ' + trunkBottomY + ' V ' + busY);

                        var firstCx = kids[0].x + (kids[0].w / 2);
                        var lastCx = kids[kids.length - 1].x + (kids[kids.length - 1].w / 2);
                        var minBusX = Math.min(pCx, firstCx, lastCx);
                        var maxBusX = Math.max(pCx, firstCx, lastCx);

                        addPath('M ' + minBusX + ' ' + busY + ' H ' + maxBusX);

                        kids.forEach(function (c) {
                            var cCx = c.x + (c.w / 2);
                            addPath('M ' + cCx + ' ' + busY + ' V ' + c.y);
                            drawForNode(c);
                        });
                    }
                }
            }
        }

        roots.forEach(drawForNode);
    }

    /* ======================================================================
       MOBILE RESPONSIVE LAYOUT & SVG CONNECTOR ENGINE
       ====================================================================== */

    function assignMobileLayoutAndSVG(inst) {
        var availableW = Math.max(240, (inst.viewport.clientWidth || window.innerWidth) - (CFG.mobilePadX * 2));
        var curY = CFG.mobilePadY;

        while (inst.svg.firstChild) {
            inst.svg.removeChild(inst.svg.firstChild);
        }

        function addPath(d) {
            var path = document.createElementNS(SVG_NS, 'path');
            path.setAttribute('d', d);
            inst.svg.appendChild(path);
        }

        function layoutMobileBranch(node, depth) {
            var x = CFG.mobilePadX + (depth * CFG.mobileIndentX);
            var w = Math.max(140, availableW - (depth * CFG.mobileIndentX));

            node.el.style.minHeight = '';
            node.el.style.width = w + 'px';
            node.el.style.left = x + 'px';
            node.el.style.top = curY + 'px';

            node.x = x;
            node.y = curY;
            node.w = node.el.offsetWidth || w;
            node.h = node.el.offsetHeight || 48;

            var extraBottom = (inst.config.collapse && node.allChildrenCount > 0) ? 10 : 0;
            curY += node.h + CFG.mobileGapY + extraBottom;

            var allKids = activeAllKids(inst, node);
            if (allKids.length > 0) {
                var trunkX = x + 10;
                var trunkStartY = node.y + node.h;
                var lastChildMidY = trunkStartY;

                allKids.forEach(function (child) {
                    layoutMobileBranch(child, depth + 1);
                    var cMidY = child.y + (child.h / 2);
                    lastChildMidY = cMidY;
                    addPath('M ' + trunkX + ' ' + cMidY + ' H ' + child.x);
                });

                addPath('M ' + trunkX + ' ' + trunkStartY + ' V ' + lastChildMidY);
            }
        }

        inst.roots.forEach(function (r) {
            layoutMobileBranch(r, 0);
        });

        var totalW = availableW + (CFG.mobilePadX * 2);
        var totalH = Math.max(120, curY + CFG.mobilePadY);

        inst.stageW = totalW;
        inst.stageH = totalH;
        inst.stage.style.transform = '';
        inst.stage.style.width = totalW + 'px';
        inst.stage.style.height = totalH + 'px';
        inst.viewport.style.height = totalH + 'px';
        inst.svg.setAttribute('viewBox', '0 0 ' + totalW + ' ' + totalH);
    }

    /* ======================================================================
       STAGE BOUNDS, SCALE & DRAG-AND-DROP (rAF throttled)
       ====================================================================== */

    function updateDesktopBoundsAndScale(inst) {
        var maxX = 400;
        var maxY = 160;

        inst.visibleFlat.forEach(function (n) {
            var r = n.x + n.w + CFG.padX;
            var b = n.y + n.h + CFG.padY + 14;
            if (r > maxX) {
                maxX = r;
            }
            if (b > maxY) {
                maxY = b;
            }
        });

        var stageW = Math.ceil(maxX);
        var stageH = Math.ceil(maxY);
        inst.stageW = stageW;
        inst.stageH = stageH;

        inst.stage.style.width = stageW + 'px';
        inst.stage.style.height = stageH + 'px';
        inst.svg.setAttribute('viewBox', '0 0 ' + stageW + ' ' + stageH);

        if (inst.interactive) {
            inst.stage.style.transform = '';
            return;
        }

        // Em tela cheia no mobile, mantem escala legivel e permite rolagem livre por toque
        if (isFullscreenActive(inst) && window.innerWidth <= MOBILE_BP) {
            inst.currentScale = 1;
            inst.stage.style.transform = '';
            inst.viewport.style.height = '';
            return;
        }

        var available = inst.viewport.clientWidth;
        if (available > 0 && stageW > available) {
            var fit = Math.max(0.42, available / stageW);
            inst.currentScale = fit;
            inst.stage.style.transform = 'scale(' + fit + ')';
            inst.viewport.style.height = Math.ceil(stageH * fit) + 'px';
        } else {
            inst.currentScale = 1;
            inst.stage.style.transform = '';
            inst.viewport.style.height = stageH + 'px';
        }
    }

    function enableDragAndDrop(inst) {
        var activeNode = null;
        var startMouseX = 0;
        var startMouseY = 0;
        var startBoxX = 0;
        var startBoxY = 0;
        var rafPending = false;
        var pendingX = 0;
        var pendingY = 0;

        inst.nodesLayer.addEventListener('mousedown', function (e) {
            var box = e.target.closest('.wporgchart-box');
            if (!box) {
                return;
            }
            var nodeId = box.dataset.nodeId;
            var found = null;
            for (var i = 0; i < inst.visibleFlat.length; i++) {
                if (inst.visibleFlat[i].id === nodeId) {
                    found = inst.visibleFlat[i];
                    break;
                }
            }
            if (!found) {
                return;
            }

            e.preventDefault();
            activeNode = found;
            startMouseX = e.clientX;
            startMouseY = e.clientY;
            startBoxX = found.x;
            startBoxY = found.y;
            box.classList.add('is-dragging');
        });

        window.addEventListener('mousemove', function (e) {
            if (!activeNode) {
                return;
            }
            var scale = inst.currentScale || 1;
            var dx = (e.clientX - startMouseX) / scale;
            var dy = (e.clientY - startMouseY) / scale;

            var nx = Math.max(8, startBoxX + dx);
            var ny = Math.max(8, startBoxY + dy);

            if (inst.snapToGrid) {
                nx = Math.round(nx / 10) * 10;
                ny = Math.round(ny / 10) * 10;
            }

            pendingX = nx;
            pendingY = ny;

            if (!rafPending) {
                rafPending = true;
                window.requestAnimationFrame(function () {
                    rafPending = false;
                    if (!activeNode) {
                        return;
                    }
                    activeNode.x = pendingX;
                    activeNode.y = pendingY;
                    activeNode.raw.custom_x = pendingX;
                    activeNode.raw.custom_y = pendingY;

                    activeNode.el.style.left = pendingX + 'px';
                    activeNode.el.style.top = pendingY + 'px';
                    activeNode.el.classList.add('is-custom-pos');

                    renderDesktopSVG(inst, inst.svg, inst.roots);
                    updateDesktopBoundsAndScale(inst);
                });
            }
        });

        window.addEventListener('mouseup', function () {
            if (!activeNode) {
                return;
            }
            activeNode.el.classList.remove('is-dragging');
            activeNode = null;

            if (typeof inst.onChange === 'function') {
                inst.onChange(inst.rawData);
            }
        });
    }

    /* ======================================================================
       SEARCH & HIGHLIGHT
       ====================================================================== */

    function applySearchHighlights(inst, autoScroll) {
        var q = normalizeSearch(inst.searchQuery);
        inst.matches = [];

        inst.visibleFlat.forEach(function (n) {
            if (!n.el) {
                return;
            }
            n.el.classList.remove('wporgchart-highlight', 'orgchart-highlight', 'wporgchart-highlight-active', 'wporgchart-dimmed');
        });

        if (!q) {
            inst.activeMatchIdx = -1;
            updateSearchStatus(inst);
            return;
        }

        // First find matches across ALL nodes and expand collapsed ancestors so matches are visible.
        var expandedAny = false;
        inst.flat.forEach(function (n) {
            if (n.searchText.indexOf(q) !== -1) {
                var cur = n.parent;
                while (cur) {
                    if (inst.collapsed[cur.pathKey]) {
                        delete inst.collapsed[cur.pathKey];
                        expandedAny = true;
                    }
                    cur = cur.parent;
                }
            }
        });

        if (expandedAny) {
            renderInstance(inst);
        }

        inst.visibleFlat.forEach(function (n) {
            if (n.searchText.indexOf(q) !== -1) {
                inst.matches.push(n);
                n.el.classList.add('wporgchart-highlight', 'orgchart-highlight');
            } else {
                n.el.classList.add('wporgchart-dimmed');
            }
        });

        if (inst.matches.length > 0) {
            if (inst.activeMatchIdx < 0 || inst.activeMatchIdx >= inst.matches.length) {
                inst.activeMatchIdx = 0;
            }
            focusMatch(inst, inst.activeMatchIdx, autoScroll);
        } else {
            inst.activeMatchIdx = -1;
        }

        updateSearchStatus(inst);
    }

    function focusMatch(inst, index, scrollIntoView) {
        if (!inst.matches.length) {
            return;
        }
        inst.matches.forEach(function (n) {
            if (n.el) {
                n.el.classList.remove('wporgchart-highlight-active');
            }
        });
        inst.activeMatchIdx = ((index % inst.matches.length) + inst.matches.length) % inst.matches.length;
        var active = inst.matches[inst.activeMatchIdx];
        if (active && active.el) {
            active.el.classList.add('wporgchart-highlight-active');
            if (scrollIntoView && active.el.scrollIntoView) {
                active.el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' });
            }
        }
        updateSearchStatus(inst);
    }

    function updateSearchStatus(inst) {
        if (!inst.ui || !inst.ui.searchStatus) {
            return;
        }
        var q = normalizeSearch(inst.searchQuery);
        if (!q) {
            inst.ui.searchStatus.textContent = '';
            inst.ui.prevBtn.disabled = true;
            inst.ui.nextBtn.disabled = true;
            inst.ui.clearBtn.hidden = true;
            return;
        }
        inst.ui.clearBtn.hidden = false;
        if (!inst.matches.length) {
            inst.ui.searchStatus.textContent = inst.i18n.noMatches;
            inst.ui.prevBtn.disabled = true;
            inst.ui.nextBtn.disabled = true;
        } else {
            inst.ui.searchStatus.textContent = (inst.activeMatchIdx + 1) + ' / ' + inst.matches.length;
            inst.ui.prevBtn.disabled = inst.matches.length < 2;
            inst.ui.nextBtn.disabled = inst.matches.length < 2;
        }
    }

    /* ======================================================================
       NATIVE PURE VECTOR SVG / 2x PNG / VECTOR PDF-PRINT EXPORT (ZERO DEPS)
       ====================================================================== */

    function wrapTextLines(text, maxChars) {
        if (!text) {
            return [];
        }
        var words = text.split(/\s+/);
        var lines = [];
        var current = '';

        words.forEach(function (word) {
            if (!current) {
                current = word;
            } else if ((current.length + 1 + word.length) <= maxChars) {
                current += ' ' + word;
            } else {
                lines.push(current);
                current = word;
            }
        });
        if (current) {
            lines.push(current);
        }
        return lines;
    }

    function buildStandaloneSvg(inst, includeHeader) {
        var stageW = Math.max(inst.stageW || 400, 320);
        var stageH = Math.max(inst.stageH || 160, 140);
        var headerH = 0;
        var metaParts = [];

        if (inst.config.version) {
            metaParts.push(inst.i18n.versionPrefix + ' ' + inst.config.version);
        }
        if (inst.config.effectiveDate) {
            metaParts.push(inst.i18n.effectiveFrom + ' ' + formatIsoDate(inst.config.effectiveDate));
        }

        if (includeHeader && (inst.config.title || metaParts.length)) {
            headerH = metaParts.length ? 54 : 38;
        }

        var totalW = stageW;
        var totalH = stageH + headerH;
        var strokeColor = window.getComputedStyle(inst.container).getPropertyValue('--connector').trim() || '#b8bcc2';
        var fontFamily = 'system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, Helvetica, Arial, sans-serif';

        var parts = [];
        parts.push('<?xml version="1.0" encoding="UTF-8"?>');
        parts.push('<svg xmlns="http://www.w3.org/2000/svg" width="' + totalW + '" height="' + totalH + '" viewBox="0 0 ' + totalW + ' ' + totalH + '">');
        parts.push('<rect width="100%" height="100%" fill="#ffffff"/>');

        if (headerH > 0) {
            if (inst.config.title) {
                parts.push('<text x="' + (totalW / 2) + '" y="24" text-anchor="middle" font-family="' + fontFamily + '" font-size="16" font-weight="700" fill="#1d2327">' + escapeXml(inst.config.title) + '</text>');
            }
            if (metaParts.length) {
                parts.push('<text x="' + (totalW / 2) + '" y="42" text-anchor="middle" font-family="' + fontFamily + '" font-size="11" fill="#50575e">' + escapeXml(metaParts.join(' · ')) + '</text>');
            }
        }

        parts.push('<g transform="translate(0,' + headerH + ')">');

        // Connector paths
        parts.push('<g fill="none" stroke="' + escapeXml(strokeColor) + '" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">');
        var paths = inst.svg.querySelectorAll('path');
        Array.prototype.forEach.call(paths, function (p) {
            var d = p.getAttribute('d');
            if (d) {
                parts.push('<path d="' + escapeXml(d) + '"/>');
            }
        });
        parts.push('</g>');

        // Node boxes
        inst.visibleFlat.forEach(function (n) {
            var raw = n.raw;
            var x = Math.round(n.x);
            var y = Math.round(n.y);
            var w = Math.round(n.w);
            var h = Math.round(n.h);
            var shape = raw.box_shape || 'rounded';
            var bg = raw.bg_color || '#2271b1';
            var fg = raw.text_color || '#ffffff';
            var border = raw.border_color || '';
            var topTitle = n.plainTop;
            var topStyle = raw.top_style || 'tab';
            var topBg = raw.top_bg_color || '#e69f00';

            var bodyEl = n.el.querySelector('.wporgchart-box-body');
            var topEl = n.el.querySelector('.wporgchart-box-top');
            var bodyY = bodyEl ? (y + bodyEl.offsetTop) : y;
            var bodyH = bodyEl ? bodyEl.offsetHeight : h;
            var rx = shape === 'square' ? 0 : (shape === 'pill' ? Math.round(bodyH / 2) : 8);

            // Body rectangle
            var strokeAttr = (border && shape !== 'square') ? (' stroke="' + escapeXml(border) + '" stroke-width="1.5"') : '';
            parts.push('<rect x="' + x + '" y="' + bodyY + '" width="' + w + '" height="' + bodyH + '" rx="' + rx + '" ry="' + rx + '" fill="' + escapeXml(bg) + '"' + strokeAttr + '/>');

            // Left accent border for square shape
            if (border && shape === 'square') {
                parts.push('<rect x="' + x + '" y="' + bodyY + '" width="4" height="' + bodyH + '" fill="' + escapeXml(border) + '"/>');
            }

            // Optional top badge
            if (topTitle && topEl) {
                var tW = topEl.offsetWidth || Math.min(w, 60);
                var tH = topEl.offsetHeight || 20;
                var tX = y === bodyY ? (x + topEl.offsetLeft) : (topStyle === 'full' ? x : Math.round(x + (w - tW) / 2));
                var tY = y + topEl.offsetTop;
                var tRx = topStyle === 'full' ? (shape === 'square' ? 0 : 6) : 6;
                var topTextColor = inst.config.theme === 'contrast' ? '#000000' : '#ffffff';
                var topStroke = inst.config.theme === 'contrast' ? ' stroke="#000000" stroke-width="1.5"' : '';
                parts.push('<rect x="' + tX + '" y="' + tY + '" width="' + tW + '" height="' + tH + '" rx="' + tRx + '" ry="' + tRx + '" fill="' + escapeXml(topBg) + '"' + topStroke + '/>');
                parts.push('<text x="' + (tX + tW / 2) + '" y="' + (tY + tH / 2 + 4) + '" text-anchor="middle" font-family="' + fontFamily + '" font-size="11.5" font-weight="600" fill="' + topTextColor + '">' + escapeXml(topTitle) + '</text>');
            }

            // Body text (title + subtitle)
            var isStaff = n.role !== 'standard';
            var titleSize = isStaff ? 11.5 : 13;
            var subSize = isStaff ? 9.5 : 10.5;
            var charFactor = isStaff ? 6.4 : 7.1;
            var maxCharsTitle = Math.max(10, Math.floor((w - 20) / charFactor));
            var maxCharsSub = Math.max(12, Math.floor((w - 20) / (charFactor * 0.85)));

            var titleLines = wrapTextLines(n.plainTitle, maxCharsTitle);
            var subLines = wrapTextLines(n.plainSub, maxCharsSub);

            var titleLineH = titleSize + 3;
            var subLineH = subSize + 3;
            var gapBetween = (titleLines.length && subLines.length) ? 4 : 0;
            var totalTextH = (titleLines.length * titleLineH) + gapBetween + (subLines.length * subLineH);

            var topPadAdjust = (topTitle && topStyle === 'tab') ? 5 : 0;
            var textStartY = bodyY + topPadAdjust + Math.max(titleSize, ((bodyH - topPadAdjust) - totalTextH) / 2 + titleSize * 0.85);
            var textCenterX = x + (w / 2);

            if (titleLines.length) {
                parts.push('<text x="' + textCenterX + '" y="' + textStartY.toFixed(1) + '" text-anchor="middle" font-family="' + fontFamily + '" font-size="' + titleSize + '" font-weight="600" fill="' + escapeXml(fg) + '">');
                titleLines.forEach(function (line, i) {
                    var dy = i === 0 ? 0 : titleLineH;
                    parts.push('<tspan x="' + textCenterX + '" dy="' + dy + '">' + escapeXml(line) + '</tspan>');
                });
                parts.push('</text>');
            }

            if (subLines.length) {
                var subStartY = textStartY + (titleLines.length ? ((titleLines.length - 1) * titleLineH + subLineH + gapBetween) : 0);
                parts.push('<text x="' + textCenterX + '" y="' + subStartY.toFixed(1) + '" text-anchor="middle" font-family="' + fontFamily + '" font-size="' + subSize + '" fill="' + escapeXml(fg) + '" fill-opacity="0.92">');
                subLines.forEach(function (line, i) {
                    var dy = i === 0 ? 0 : subLineH;
                    parts.push('<tspan x="' + textCenterX + '" dy="' + dy + '">' + escapeXml(line) + '</tspan>');
                });
                parts.push('</text>');
            }
        });

        parts.push('</g></svg>');
        return {
            svg: parts.join(''),
            width: totalW,
            height: totalH
        };
    }

    function downloadBlob(filename, blob) {
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(function () {
            URL.revokeObjectURL(url);
        }, 1200);
    }

    function exportAsSvg(inst) {
        var result = buildStandaloneSvg(inst, true);
        var blob = new Blob([result.svg], { type: 'image/svg+xml;charset=utf-8' });
        downloadBlob(slugifyFilename(inst.config.title) + '.svg', blob);
    }

    function exportAsPng(inst) {
        var result = buildStandaloneSvg(inst, true);
        var maxSide = Math.max(result.width, result.height);
        var scale = maxSide > 4000 ? 1 : 2;
        var svgBlob = new Blob([result.svg], { type: 'image/svg+xml;charset=utf-8' });
        var url = URL.createObjectURL(svgBlob);
        var img = new Image();

        img.onload = function () {
            var canvas = document.createElement('canvas');
            canvas.width = Math.round(result.width * scale);
            canvas.height = Math.round(result.height * scale);
            var ctx = canvas.getContext('2d');
            if (ctx) {
                ctx.fillStyle = '#ffffff';
                ctx.fillRect(0, 0, canvas.width, canvas.height);
                ctx.scale(scale, scale);
                ctx.drawImage(img, 0, 0, result.width, result.height);
                if (canvas.toBlob) {
                    canvas.toBlob(function (pngBlob) {
                        if (pngBlob) {
                            downloadBlob(slugifyFilename(inst.config.title) + '.png', pngBlob);
                        }
                        URL.revokeObjectURL(url);
                    }, 'image/png');
                    return;
                }
            }
            URL.revokeObjectURL(url);
        };
        img.onerror = function () {
            URL.revokeObjectURL(url);
        };
        img.src = url;
    }

    function printOrSavePdf(inst) {
        var result = buildStandaloneSvg(inst, true);
        var orientation = result.width >= result.height ? 'landscape' : 'portrait';
        var htmlDoc = '<!DOCTYPE html><html><head><meta charset="utf-8">'
            + '<title>' + escapeXml(inst.config.title || 'Organograma') + '</title>'
            + '<style>'
            + '@page{size:' + orientation + ';margin:10mm;}'
            + 'html,body{margin:0;padding:0;background:#fff;-webkit-print-color-adjust:exact;print-color-adjust:exact;}'
            + 'svg{display:block;max-width:100%;max-height:95vh;width:auto;height:auto;margin:0 auto;}'
            + '</style></head><body>' + result.svg + '</body></html>';

        var iframe = document.createElement('iframe');
        iframe.style.position = 'fixed';
        iframe.style.right = '0';
        iframe.style.bottom = '0';
        iframe.style.width = '0';
        iframe.style.height = '0';
        iframe.style.border = '0';
        document.body.appendChild(iframe);

        var doc = iframe.contentWindow.document;
        doc.open();
        doc.write(htmlDoc);
        doc.close();

        setTimeout(function () {
            try {
                iframe.contentWindow.focus();
                iframe.contentWindow.print();
            } finally {
                setTimeout(function () {
                    if (iframe.parentNode) {
                        iframe.parentNode.removeChild(iframe);
                    }
                }, 1500);
            }
        }, 120);
    }

    /* ======================================================================
       FULLSCREEN MODE (HTML5 Fullscreen API + Cross-browser fallback)
       ====================================================================== */

    function isFullscreenActive(inst) {
        var fsEl = document.fullscreenElement || document.webkitFullscreenElement || document.mozFullScreenElement || document.msFullscreenElement;
        return Boolean(fsEl && (fsEl === inst.host || fsEl === inst.container)) || (inst.container && inst.container.classList.contains('is-fullscreen'));
    }

    function updateFullscreenButtonState(inst) {
        if (!inst.ui || !inst.ui.fullscreenBtn) {
            return;
        }
        var isFull = isFullscreenActive(inst);
        var isMob = window.innerWidth <= MOBILE_BP;
        var label;
        if (isMob) {
            label = isFull
                ? (inst.i18n.closeViewMobile || 'Fechar visualização')
                : (inst.i18n.viewChartMobile || 'Visualizar organograma');
        } else {
            label = isFull
                ? (inst.i18n.exitFullscreen || 'Sair da tela cheia')
                : (inst.i18n.fullscreen || 'Tela cheia');
        }

        var iconSvg = isFull
            ? '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" class="wporgchart-btn-svg"><path d="M18 6L6 18M6 6l12 12"/></svg>'
            : '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" class="wporgchart-btn-svg"><path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3"/></svg>';
        inst.ui.fullscreenBtn.innerHTML = iconSvg + '<span>' + escapeXml(label) + '</span>';
        inst.ui.fullscreenBtn.setAttribute('aria-label', label);
        inst.ui.fullscreenBtn.title = label;
        inst.ui.fullscreenBtn.classList.toggle('is-active', isFull);
    }

    function enterFullscreen(inst) {
        var target = inst.host;
        inst.host.classList.add('is-fullscreen');
        inst.container.classList.add('is-fullscreen');
        if (document.body) {
            document.body.classList.add('wporgchart-body-fullscreen');
        }
        updateFullscreenButtonState(inst);

        var req = target.requestFullscreen || target.webkitRequestFullscreen || target.mozRequestFullScreen || target.msRequestFullscreen;
        if (req) {
            try {
                var promise = req.call(target);
                if (promise && promise.catch) {
                    promise.catch(function () {});
                }
            } catch (e) {}
        }

        setTimeout(function () {
            renderInstance(inst);
        }, 80);
    }

    function exitFullscreen(inst) {
        var fsEl = document.fullscreenElement || document.webkitFullscreenElement || document.mozFullScreenElement || document.msFullscreenElement;
        if (fsEl) {
            var exit = document.exitFullscreen || document.webkitExitFullscreen || document.mozCancelFullScreen || document.msExitFullscreen;
            if (exit) {
                try {
                    var promise = exit.call(document);
                    if (promise && promise.catch) {
                        promise.catch(function () {});
                    }
                } catch (e) {}
            }
        }

        inst.host.classList.remove('is-fullscreen');
        inst.container.classList.remove('is-fullscreen');
        if (document.body) {
            document.body.classList.remove('wporgchart-body-fullscreen');
        }
        updateFullscreenButtonState(inst);

        setTimeout(function () {
            renderInstance(inst);
        }, 80);
    }

    /* ======================================================================
       SCREEN-READER SEMANTIC TREE & TOOLBAR UI
       ====================================================================== */

    function renderSrTree(inst) {
        if (!inst.srNav) {
            return;
        }
        inst.srNav.innerHTML = '';
        if (!inst.roots.length) {
            return;
        }

        function buildList(nodes) {
            var ul = document.createElement('ul');
            nodes.forEach(function (n) {
                var li = document.createElement('li');
                var label = [n.plainTop, n.plainTitle, n.plainSub].filter(Boolean).join(' — ');
                if (isSafeUrl(n.raw.url)) {
                    var a = document.createElement('a');
                    a.href = n.raw.url.trim();
                    if (n.raw.url_target === '_blank') {
                        a.target = '_blank';
                        a.rel = 'noopener noreferrer';
                    }
                    a.textContent = label;
                    li.appendChild(a);
                } else {
                    li.textContent = label;
                }
                var kids = [].concat(n.staffLeft, n.staffRight, n.children);
                if (kids.length) {
                    li.appendChild(buildList(kids));
                }
                ul.appendChild(li);
            });
            return ul;
        }

        inst.srNav.appendChild(buildList(inst.roots));
    }

    function buildToolbar(inst) {
        if (inst.interactive) {
            return null;
        }
        var showSearch = Boolean(inst.config.search);
        var showCollapseBtns = Boolean(inst.config.collapse);
        var showExport = Boolean(inst.config.export);
        var showFullscreen = inst.config.fullscreen !== undefined ? Boolean(inst.config.fullscreen) : true;

        if (!showSearch && !showCollapseBtns && !showExport && !showFullscreen) {
            return null;
        }

        var t = inst.i18n;
        var bar = document.createElement('div');
        bar.className = 'wporgchart-toolbar';
        inst.ui = {};

        if (showSearch) {
            var searchGroup = document.createElement('div');
            searchGroup.className = 'wporgchart-toolbar-group wporgchart-search-group';

            var input = document.createElement('input');
            input.type = 'search';
            input.className = 'wporgchart-search-input';
            input.placeholder = t.searchLabel;
            input.setAttribute('aria-label', t.searchLabel);

            var status = document.createElement('span');
            status.className = 'wporgchart-search-status';
            status.setAttribute('aria-live', 'polite');

            var prevBtn = document.createElement('button');
            prevBtn.type = 'button';
            prevBtn.className = 'wporgchart-btn';
            prevBtn.textContent = '‹';
            prevBtn.disabled = true;
            prevBtn.setAttribute('aria-label', t.prevMatch);
            prevBtn.title = t.prevMatch;

            var nextBtn = document.createElement('button');
            nextBtn.type = 'button';
            nextBtn.className = 'wporgchart-btn';
            nextBtn.textContent = '›';
            nextBtn.disabled = true;
            nextBtn.setAttribute('aria-label', t.nextMatch);
            nextBtn.title = t.nextMatch;

            var clearBtn = document.createElement('button');
            clearBtn.type = 'button';
            clearBtn.className = 'wporgchart-btn';
            clearBtn.textContent = '×';
            clearBtn.hidden = true;
            clearBtn.setAttribute('aria-label', t.searchClear);
            clearBtn.title = t.searchClear;

            var debounceTimer = null;
            input.addEventListener('input', function () {
                clearTimeout(debounceTimer);
                debounceTimer = setTimeout(function () {
                    inst.searchQuery = input.value;
                    inst.activeMatchIdx = 0;
                    applySearchHighlights(inst, true);
                }, 120);
            });

            input.addEventListener('keydown', function (e) {
                if (e.key === 'Enter' && inst.matches.length) {
                    e.preventDefault();
                    focusMatch(inst, inst.activeMatchIdx + (e.shiftKey ? -1 : 1), true);
                } else if (e.key === 'Escape') {
                    input.value = '';
                    inst.searchQuery = '';
                    applySearchHighlights(inst, false);
                }
            });

            prevBtn.addEventListener('click', function () {
                focusMatch(inst, inst.activeMatchIdx - 1, true);
            });

            nextBtn.addEventListener('click', function () {
                focusMatch(inst, inst.activeMatchIdx + 1, true);
            });

            clearBtn.addEventListener('click', function () {
                input.value = '';
                inst.searchQuery = '';
                applySearchHighlights(inst, false);
                input.focus();
            });

            searchGroup.appendChild(input);
            searchGroup.appendChild(status);
            searchGroup.appendChild(prevBtn);
            searchGroup.appendChild(nextBtn);
            searchGroup.appendChild(clearBtn);
            bar.appendChild(searchGroup);

            inst.ui.searchInput = input;
            inst.ui.searchStatus = status;
            inst.ui.prevBtn = prevBtn;
            inst.ui.nextBtn = nextBtn;
            inst.ui.clearBtn = clearBtn;
        }

        if (showCollapseBtns) {
            var collapseGroup = document.createElement('div');
            collapseGroup.className = 'wporgchart-toolbar-group';

            var expandBtn = document.createElement('button');
            expandBtn.type = 'button';
            expandBtn.className = 'wporgchart-btn';
            expandBtn.textContent = t.expandAll;
            expandBtn.addEventListener('click', function () {
                inst.collapsed = {};
                renderInstance(inst);
                if (inst.searchQuery) {
                    applySearchHighlights(inst, false);
                }
            });

            var collapseBtn = document.createElement('button');
            collapseBtn.type = 'button';
            collapseBtn.className = 'wporgchart-btn';
            collapseBtn.textContent = t.collapseAll;
            collapseBtn.addEventListener('click', function () {
                inst.collapsed = {};
                inst.flat.forEach(function (n) {
                    if (n.allChildrenCount > 0) {
                        inst.collapsed[n.pathKey] = true;
                    }
                });
                renderInstance(inst);
            });

            collapseGroup.appendChild(expandBtn);
            collapseGroup.appendChild(collapseBtn);
            bar.appendChild(collapseGroup);
            inst.ui.collapseGroup = collapseGroup;
        }

        // Export group is always available in fullscreen, and in inline view when enabled
        var exportGroup = document.createElement('div');
        exportGroup.className = 'wporgchart-toolbar-group wporgchart-export-group';
        if (!showExport) {
            exportGroup.classList.add('wporgchart-export-fullscreen-only');
        }

        var pngBtn = document.createElement('button');
        pngBtn.type = 'button';
        pngBtn.className = 'wporgchart-btn';
        pngBtn.textContent = t.exportPng || 'PNG';
        pngBtn.title = 'PNG';
        pngBtn.addEventListener('click', function () {
            exportAsPng(inst);
        });

        var svgBtn = document.createElement('button');
        svgBtn.type = 'button';
        svgBtn.className = 'wporgchart-btn';
        svgBtn.textContent = t.exportSvg || 'SVG';
        svgBtn.title = 'SVG';
        svgBtn.addEventListener('click', function () {
            exportAsSvg(inst);
        });

        var pdfBtn = document.createElement('button');
        pdfBtn.type = 'button';
        pdfBtn.className = 'wporgchart-btn';
        pdfBtn.textContent = t.printPdf || 'PDF';
        pdfBtn.title = 'PDF';
        pdfBtn.addEventListener('click', function () {
            printOrSavePdf(inst);
        });

        exportGroup.appendChild(pngBtn);
        exportGroup.appendChild(svgBtn);
        exportGroup.appendChild(pdfBtn);
        bar.appendChild(exportGroup);
        inst.ui.exportGroup = exportGroup;

        if (showFullscreen) {
            var fsGroup = document.createElement('div');
            fsGroup.className = 'wporgchart-toolbar-group wporgchart-fullscreen-group';

            var fsBtn = document.createElement('button');
            fsBtn.type = 'button';
            fsBtn.className = 'wporgchart-btn wporgchart-btn-fullscreen';
            fsGroup.appendChild(fsBtn);
            bar.appendChild(fsGroup);
            inst.ui.fullscreenBtn = fsBtn;
            updateFullscreenButtonState(inst);

            fsBtn.addEventListener('click', function () {
                if (isFullscreenActive(inst)) {
                    exitFullscreen(inst);
                } else {
                    enterFullscreen(inst);
                }
            });
        }

        return bar;
    }

    function applyInitialDepth(inst) {
        if (inst.interactive || !inst.config.collapse || !inst.config.depth || inst.config.depth <= 0) {
            return;
        }
        var maxOpenLevel = inst.config.depth - 1;
        inst.flat.forEach(function (n) {
            if (n.level >= maxOpenLevel && n.allChildrenCount > 0) {
                inst.collapsed[n.pathKey] = true;
            }
        });
    }

    function renderInstance(inst) {
        inst.nodesLayer.innerHTML = '';
        var parsed = parseNodes(inst.rawData);
        inst.roots = parsed.roots;
        inst.flat = parsed.flat;

        if (!inst.depthInitialized) {
            inst.depthInitialized = true;
            applyInitialDepth(inst);
        }

        // Hide expand/collapse toolbar buttons when chart has only 1 level (no collapsible nodes).
        if (inst.ui && inst.ui.collapseGroup) {
            var hasAnyBranch = inst.flat.some(function (n) { return n.allChildrenCount > 0; });
            inst.ui.collapseGroup.hidden = !hasAnyBranch;
        }

        inst.visibleFlat = collectVisible(inst, inst.roots);

        inst.visibleFlat.forEach(function (n) {
            inst.nodesLayer.appendChild(createBoxElement(inst, n));
        });

        var mobile = isMobileViewport(inst);
        inst.container.classList.toggle('is-mobile', mobile);

        if (mobile) {
            assignMobileLayoutAndSVG(inst);
        } else {
            measureDesktopBoxes(inst, inst.roots, inst.visibleFlat);
            assignDesktopCoordinates(inst, inst.roots, inst.visibleFlat);
            renderDesktopSVG(inst, inst.svg, inst.roots);
            updateDesktopBoundsAndScale(inst);
        }

        renderSrTree(inst);
        updateFullscreenButtonState(inst);
    }

    function parseHostConfig(host, options) {
        var rawAttr = host.getAttribute('data-config');
        var parsed = {};
        if (rawAttr) {
            try {
                parsed = JSON.parse(rawAttr) || {};
            } catch (e) {
                parsed = {};
            }
        }
        var optCfg = options.config || {};
        return {
            title: optCfg.title !== undefined ? optCfg.title : (parsed.title || ''),
            theme: optCfg.theme !== undefined ? optCfg.theme : (parsed.theme || 'custom'),
            search: optCfg.search !== undefined ? Boolean(optCfg.search) : Boolean(parsed.search),
            collapse: optCfg.collapse !== undefined ? Boolean(optCfg.collapse) : Boolean(parsed.collapse),
            depth: optCfg.depth !== undefined ? Number(optCfg.depth) || 0 : (Number(parsed.depth) || 0),
            export: optCfg.export !== undefined ? Boolean(optCfg.export) : Boolean(parsed.export),
            fullscreen: optCfg.fullscreen !== undefined ? Boolean(optCfg.fullscreen) : (parsed.fullscreen !== undefined ? Boolean(parsed.fullscreen) : true),
            version: optCfg.version !== undefined ? optCfg.version : (parsed.version || ''),
            effectiveDate: optCfg.effectiveDate !== undefined ? optCfg.effectiveDate : (parsed.effectiveDate || ''),
            i18n: Object.assign({}, DEFAULT_I18N, parsed.i18n || {}, optCfg.i18n || {})
        };
    }

    function mountHost(host, options) {
        options = options || {};
        var rawData = options.data || null;

        if (!rawData) {
            var jsonScript = host.querySelector('script.wporgchart-json');
            if (!jsonScript) {
                return null;
            }
            try {
                rawData = JSON.parse(jsonScript.textContent || '[]');
            } catch (e) {
                rawData = [];
            }
        }

        var cssUrl = host.getAttribute('data-css-url') || '';
        var interactive = host.getAttribute('data-interactive') === '1' || Boolean(options.interactive);
        var config = parseHostConfig(host, options);
        var inheritedFont = window.getComputedStyle(host).fontFamily;
        if (inheritedFont) {
            host.style.setProperty('--orgchart-font-family', inheritedFont);
        }

        var root = host.shadowRoot || (host.attachShadow ? host.attachShadow({ mode: 'open' }) : host);
        root.innerHTML = '';

        var inst = {
            host: host,
            root: root,
            rawData: rawData,
            config: config,
            i18n: config.i18n,
            interactive: interactive,
            snapToGrid: options.snapToGrid !== undefined ? options.snapToGrid : true,
            onChange: options.onChange || null,
            roots: [],
            flat: [],
            visibleFlat: [],
            collapsed: {},
            depthInitialized: false,
            searchQuery: '',
            matches: [],
            activeMatchIdx: -1,
            currentScale: 1,
            stageW: 400,
            stageH: 160,
            ui: null
        };

        if (cssUrl) {
            var link = document.createElement('link');
            link.rel = 'stylesheet';
            link.href = cssUrl;
            link.addEventListener('load', function () {
                renderInstance(inst);
                if (inst.searchQuery) {
                    applySearchHighlights(inst, false);
                }
            });
            root.appendChild(link);
        }

        var container = document.createElement('div');
        container.className = 'wporgchart-container theme-' + config.theme + (interactive ? ' is-interactive' : '');
        if (!interactive) {
            container.setAttribute('role', 'region');
            container.setAttribute('aria-label', config.i18n.regionLabel);
        }

        var toolbar = buildToolbar(inst);
        if (toolbar) {
            container.appendChild(toolbar);
        }

        var viewport = document.createElement('div');
        viewport.className = 'wporgchart-viewport';

        var stage = document.createElement('div');
        stage.className = 'wporgchart-stage';

        var svg = document.createElementNS(SVG_NS, 'svg');
        svg.setAttribute('class', 'wporgchart-svg');
        svg.setAttribute('aria-hidden', 'true');

        var nodesLayer = document.createElement('div');
        nodesLayer.className = 'wporgchart-nodes-layer';

        stage.appendChild(svg);
        stage.appendChild(nodesLayer);
        viewport.appendChild(stage);
        container.appendChild(viewport);

        // Optional version / effective date institutional footer
        if (!interactive && (config.version || config.effectiveDate)) {
            var metaFooter = document.createElement('div');
            metaFooter.className = 'wporgchart-meta-footer';
            var metaItems = [];
            if (config.version) {
                metaItems.push(config.i18n.versionPrefix + ': ' + config.version);
            }
            if (config.effectiveDate) {
                metaItems.push(config.i18n.effectiveFrom + ': ' + formatIsoDate(config.effectiveDate));
            }
            metaFooter.textContent = metaItems.join(' · ');
            container.appendChild(metaFooter);
        }

        // Screen-reader accessible semantic hierarchy tree
        if (!interactive) {
            var srNav = document.createElement('nav');
            srNav.className = 'wporgchart-sr-only';
            srNav.setAttribute('aria-label', config.i18n.srTreeTitle);
            container.appendChild(srNav);
            inst.srNav = srNav;
        }

        root.appendChild(container);

        inst.container = container;
        inst.viewport = viewport;
        inst.stage = stage;
        inst.svg = svg;
        inst.nodesLayer = nodesLayer;

        if (interactive) {
            enableDragAndDrop(inst);
        }

        renderInstance(inst);
        instances.push(inst);

        return {
            update: function (newData) {
                inst.rawData = newData;
                renderInstance(inst);
            },
            setSnap: function (snap) {
                inst.snapToGrid = Boolean(snap);
            },
            setTheme: function (themeName) {
                var nextTheme = themeName || 'custom';
                inst.container.className = inst.container.className.replace(/\btheme-\S+/g, '').trim() + ' theme-' + nextTheme;
                inst.config.theme = nextTheme;
            }
        };
    }

    function initFrontend() {
        var hosts = document.querySelectorAll('.wporgchart-host:not([data-interactive="1"])');
        Array.prototype.forEach.call(hosts, function (host) {
            mountHost(host);
        });

        if (document.fonts && document.fonts.ready) {
            document.fonts.ready.then(function () {
                instances.forEach(renderInstance);
            });
        }
    }

    window.OrgChartsEngine = {
        mount: mountHost,
        refreshAll: function () {
            instances.forEach(renderInstance);
        }
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initFrontend);
    } else {
        initFrontend();
    }

    window.addEventListener('resize', function () {
        clearTimeout(window.__orgchartsResize);
        window.__orgchartsResize = setTimeout(function () {
            instances.forEach(function (inst) {
                if (!inst.interactive) {
                    renderInstance(inst);
                    if (inst.searchQuery) {
                        applySearchHighlights(inst, false);
                    }
                }
            });
        }, 150);
    });

    document.addEventListener('fullscreenchange', function () {
        var fsEl = document.fullscreenElement || document.webkitFullscreenElement || document.mozFullScreenElement || document.msFullscreenElement;
        instances.forEach(function (inst) {
            if (!inst.interactive) {
                if (!fsEl && inst.container && inst.container.classList.contains('is-fullscreen')) {
                    inst.host.classList.remove('is-fullscreen');
                    inst.container.classList.remove('is-fullscreen');
                    if (document.body) {
                        document.body.classList.remove('wporgchart-body-fullscreen');
                    }
                    updateFullscreenButtonState(inst);
                    renderInstance(inst);
                }
            }
        });
    });

    document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') {
            instances.forEach(function (inst) {
                if (!inst.interactive && isFullscreenActive(inst)) {
                    exitFullscreen(inst);
                }
            });
        }
    });
})();
