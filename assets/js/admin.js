(function ($) {
    'use strict';

    var cfg = window.orgchartsAdmin || {};
    var i18n = cfg.i18n || {};
    var themes = cfg.themes || {};
    var $dataField = $('#orgcharts-data-field');
    var $tree = $('#orgcharts-tree');
    var $validatorBox = $('#orgcharts-validator-box');
    var treeData = [];
    var previewController = null;

    var MAX_HISTORY = 50;
    var historyPast = [];
    var historyFuture = [];
    var lastSerialized = '[]';

    function cloneTree(data) {
        return JSON.parse(JSON.stringify(data || []));
    }

    function updateHistoryButtons() {
        $('#orgcharts-undo').prop('disabled', historyPast.length === 0);
        $('#orgcharts-redo').prop('disabled', historyFuture.length === 0);
    }

    function recordSnapshot(customSnapshot) {
        var snap = customSnapshot !== undefined ? customSnapshot : cloneTree(treeData);
        historyPast.push(snap);
        if (historyPast.length > MAX_HISTORY) {
            historyPast.shift();
        }
        historyFuture = [];
        updateHistoryButtons();
    }

    function undo() {
        if (!historyPast.length) {
            return;
        }
        historyFuture.push(cloneTree(treeData));
        treeData = historyPast.pop();
        saveData();
        renderTree();
        updateHistoryButtons();
    }

    function redo() {
        if (!historyFuture.length) {
            return;
        }
        historyPast.push(cloneTree(treeData));
        treeData = historyFuture.pop();
        saveData();
        renderTree();
        updateHistoryButtons();
    }

    function loadData() {
        try {
            var parsed = JSON.parse($dataField.val() || '[]');
            treeData = Array.isArray(parsed) ? parsed : [];
        } catch (e) {
            treeData = [];
        }
        lastSerialized = JSON.stringify(treeData);
    }

    function saveData(skipPreviewSync) {
        lastSerialized = JSON.stringify(treeData);
        $dataField.val(lastSerialized);
        if (!skipPreviewSync && previewController) {
            previewController.update(treeData);
        }
        runValidator();
    }

    function clearCustomPositions(nodes) {
        if (!Array.isArray(nodes)) {
            return;
        }
        nodes.forEach(function (n) {
            n.custom_x = null;
            n.custom_y = null;
            if (Array.isArray(n.children)) {
                clearCustomPositions(n.children);
            }
        });
    }

    function stripHtml(html) {
        if (!html) {
            return '';
        }
        var div = document.createElement('div');
        div.innerHTML = String(html);
        return (div.textContent || div.innerText || '').trim();
    }

    function isSafeUrl(url) {
        if (!url || typeof url !== 'string') {
            return true;
        }
        var trimmed = url.trim();
        if (!trimmed) {
            return true;
        }
        return /^(https?:\/\/|\/|#|\?|mailto:|tel:)/i.test(trimmed);
    }

    function hexToRgb(hex) {
        if (!hex || typeof hex !== 'string') {
            return null;
        }
        var h = hex.trim().replace(/^#/, '');
        if (h.length === 3) {
            h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
        }
        if (!/^[0-9a-fA-F]{6}$/.test(h)) {
            return null;
        }
        return [
            parseInt(h.slice(0, 2), 16),
            parseInt(h.slice(2, 4), 16),
            parseInt(h.slice(4, 6), 16)
        ];
    }

    function relativeLuminance(rgb) {
        var vals = rgb.map(function (c) {
            var s = c / 255;
            return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
        });
        return 0.2126 * vals[0] + 0.7152 * vals[1] + 0.0722 * vals[2];
    }

    function contrastRatio(hexA, hexB) {
        var rgbA = hexToRgb(hexA);
        var rgbB = hexToRgb(hexB);
        if (!rgbA || !rgbB) {
            return null;
        }
        var l1 = relativeLuminance(rgbA);
        var l2 = relativeLuminance(rgbB);
        var bright = Math.max(l1, l2);
        var dark = Math.min(l1, l2);
        return (bright + 0.05) / (dark + 0.05);
    }

    var isValidatorOpen = false;

    function runValidator(forceToggle) {
        if (!$validatorBox.length) {
            return;
        }

        if (forceToggle === true) {
            isValidatorOpen = !isValidatorOpen;
        }

        if (!isValidatorOpen) {
            $validatorBox.prop('hidden', true).empty();
            $('#orgcharts-toggle-validator').removeClass('is-active');
            return;
        }

        $('#orgcharts-toggle-validator').addClass('is-active');

        var issues = [];

        function walk(nodes, path) {
            if (!Array.isArray(nodes)) {
                return;
            }
            nodes.forEach(function (node, idx) {
                var curPath = path.concat([idx]);
                var plainTitle = stripHtml(node.title || '');
                var label = plainTitle || ('#' + curPath.map(function (n) { return n + 1; }).join('.'));

                if (!plainTitle) {
                    issues.push({
                        path: curPath,
                        label: label,
                        message: i18n.valEmptyTitle || 'Nó sem título'
                    });
                }

                if (node.url && !isSafeUrl(node.url)) {
                    issues.push({
                        path: curPath,
                        label: label,
                        message: (i18n.valBadUrl || 'URL inválida') + ' (' + node.url + ')'
                    });
                }

                var ratio = contrastRatio(node.bg_color || '#2271b1', node.text_color || '#ffffff');
                if (ratio !== null && ratio < 4.5) {
                    issues.push({
                        path: curPath,
                        label: label,
                        message: (i18n.valLowContrast || 'Baixo contraste de cor (WCAG AA < 4.5:1)') + ' — ' + ratio.toFixed(2) + ':1'
                    });
                }

                if (Array.isArray(node.children) && node.children.length) {
                    walk(node.children, curPath);
                }
            });
        }

        walk(treeData, []);

        $validatorBox.prop('hidden', false).empty();

        if (!issues.length) {
            $validatorBox.removeClass('has-issues').addClass('is-clean');
            var $cleanHeader = $('<div class="orgcharts-validator-header">');
            $cleanHeader.append(
                $('<span>').html('<span class="dashicons dashicons-yes-alt"></span> <strong>' + (i18n.valCleanTitle || 'Tudo certo na estrutura!') + '</strong>')
            );
            var $cleanCloseBtn = $('<button type="button" class="orgcharts-validator-close" title="' + (i18n.valClose || 'Fechar') + '">&times;</button>');
            $cleanCloseBtn.on('click', function () {
                runValidator(true);
            });
            $cleanHeader.append($cleanCloseBtn);
            var $cleanMsg = $('<p class="orgcharts-validator-clean-msg">').text(i18n.valSuccess || 'Nenhum problema encontrado. O organograma está consistente.');
            $validatorBox.append($cleanHeader, $cleanMsg);
            return;
        }

        $validatorBox.removeClass('is-clean').addClass('has-issues');
        var $header = $('<div class="orgcharts-validator-header">');
        $header.append(
            $('<span>').html('<span class="dashicons dashicons-warning"></span> <strong>' + (i18n.valTitle || 'Validação de consistência') + '</strong> (' + issues.length + ')')
        );
        var $closeBtn = $('<button type="button" class="orgcharts-validator-close" title="' + (i18n.valClose || 'Fechar') + '">&times;</button>');
        $closeBtn.on('click', function () {
            runValidator(true);
        });
        $header.append($closeBtn);

        var $list = $('<ul class="orgcharts-validator-list">');

        issues.forEach(function (issue) {
            var pathKey = issue.path.join('-');
            var $btn = $('<button type="button" class="button-link">')
                .text(issue.label + ': ' + issue.message)
                .on('click', function () {
                    var $target = $tree.find('.orgcharts-item-card[data-path="' + pathKey + '"]');
                    if ($target.length) {
                        $tree.find('.orgcharts-item-card.is-flash').removeClass('is-flash');
                        $target.addClass('is-flash');
                        $target[0].scrollIntoView({ behavior: 'smooth', block: 'center' });
                        setTimeout(function () {
                            $target.removeClass('is-flash');
                        }, 2200);
                    }
                });
            $list.append($('<li>').append($btn));
        });

        $validatorBox.append($header, $list);
    }

    function getNodeAtPath(path) {
        var list = treeData;
        var node = null;
        for (var i = 0; i < path.length; i++) {
            node = list[path[i]];
            if (!node) {
                return null;
            }
            list = node.children || [];
        }
        return node;
    }

    function getParentList(path) {
        if (path.length === 1) {
            return treeData;
        }
        var parent = getNodeAtPath(path.slice(0, -1));
        if (!parent.children) {
            parent.children = [];
        }
        return parent.children;
    }

    function renderTree() {
        $tree.empty();
        treeData.forEach(function (node, idx) {
            $tree.append(buildItemElement(node, [idx], treeData.length));
        });
    }

    function buildItemElement(node, path, siblingCount) {
        var idx = path[path.length - 1];
        var $li = $('<li>');
        var $card = $('<div class="orgcharts-item-card">')
            .attr('data-path', path.join('-'))
            .css('border-left-color', node.bg_color || '#2271b1');
        var $info = $('<div class="orgcharts-item-info">');

        var $titleRow = $('<div class="orgcharts-item-title">').html(node.title || '');
        if (node.top_title) {
            $titleRow.prepend($('<span class="orgcharts-item-badge">').text(node.top_title + ' ▲'));
        }
        if (node.node_role === 'staff-left') {
            $titleRow.append($('<span class="orgcharts-item-badge">').text('Staff Esquerda'));
        } else if (node.node_role === 'staff-right') {
            $titleRow.append($('<span class="orgcharts-item-badge">').text('Staff Direita'));
        }
        if (node.children_dir === 'vertical') {
            $titleRow.append($('<span class="orgcharts-item-badge">').text('Filhos Verticais'));
        }
        if (node.url) {
            $titleRow.append($('<span class="orgcharts-item-badge">').attr('title', node.url).text('🔗 Link'));
        }
        if (typeof node.custom_x === 'number' && typeof node.custom_y === 'number') {
            $titleRow.append($('<span class="orgcharts-item-badge">').text('📌 Posição Livre'));
        }

        $info.append($titleRow);
        if (node.subtitle) {
            $info.append($('<div class="orgcharts-item-subtitle">').html(node.subtitle));
        }

        var $actions = $('<div class="orgcharts-item-actions">');
        var $upBtn    = $('<button type="button" class="button">').attr('title', i18n.moveUp || 'Mover para cima').prop('disabled', idx === 0).append('<span class="dashicons dashicons-arrow-up-alt2"></span>');
        var $downBtn  = $('<button type="button" class="button">').attr('title', i18n.moveDown || 'Mover para baixo').prop('disabled', idx >= siblingCount - 1).append('<span class="dashicons dashicons-arrow-down-alt2"></span>');
        var $editBtn  = $('<button type="button" class="button">').attr('title', i18n.editNode || 'Edit').append('<span class="dashicons dashicons-edit"></span>');
        var $addBtn   = $('<button type="button" class="button">').attr('title', i18n.addNode || 'Add Child').append('<span class="dashicons dashicons-plus"></span>');
        var $cloneBtn = $('<button type="button" class="button">').attr('title', i18n.cloneNode || 'Clonar ramo').append('<span class="dashicons dashicons-admin-page"></span>');
        var $delBtn   = $('<button type="button" class="button">').attr('title', i18n.deleteNode || 'Delete').append('<span class="dashicons dashicons-trash"></span>');

        $upBtn.on('click', function () {
            if (idx <= 0) {
                return;
            }
            recordSnapshot();
            var list = getParentList(path);
            var tmp = list[idx - 1];
            list[idx - 1] = list[idx];
            list[idx] = tmp;
            saveData();
            renderTree();
        });

        $downBtn.on('click', function () {
            var list = getParentList(path);
            if (idx >= list.length - 1) {
                return;
            }
            recordSnapshot();
            var tmp = list[idx + 1];
            list[idx + 1] = list[idx];
            list[idx] = tmp;
            saveData();
            renderTree();
        });

        $editBtn.on('click', function () {
            openModal(node, function (updated) {
                recordSnapshot();
                Object.assign(node, updated);
                saveData();
                renderTree();
            });
        });

        $addBtn.on('click', function () {
            openModal({
                top_title: '',
                top_bg_color: '#e69f00',
                top_style: 'tab',
                box_shape: 'rounded',
                border_color: '',
                title: '',
                subtitle: '',
                url: '',
                url_target: '_self',
                node_role: 'standard',
                children_dir: 'horizontal',
                bg_color: '#2271b1',
                text_color: '#ffffff'
            }, function (created) {
                recordSnapshot();
                if (!Array.isArray(node.children)) {
                    node.children = [];
                }
                created.custom_x = null;
                created.custom_y = null;
                created.children = [];
                node.children.push(created);
                saveData();
                renderTree();
            });
        });

        $cloneBtn.on('click', function () {
            recordSnapshot();
            var copy = cloneTree(node);
            clearCustomPositions([copy]);
            copy.title = (copy.title || '') + ' (Cópia)';
            var list = getParentList(path);
            list.splice(idx + 1, 0, copy);
            saveData();
            renderTree();
        });

        $delBtn.on('click', function () {
            if (!window.confirm(i18n.confirmDel || 'Delete this node?')) {
                return;
            }
            recordSnapshot();
            var list = getParentList(path);
            list.splice(idx, 1);
            saveData();
            renderTree();
        });

        $actions.append($upBtn, $downBtn, $editBtn, $addBtn, $cloneBtn, $delBtn);
        $card.append($info, $actions);
        $li.append($card);

        if (Array.isArray(node.children) && node.children.length) {
            var $sub = $('<ul>');
            node.children.forEach(function (child, cIdx) {
                $sub.append(buildItemElement(child, path.concat([cIdx]), node.children.length));
            });
            $li.append($sub);
        }

        return $li;
    }

    function openModal(initial, onSave) {
        var isEdit = Boolean(initial && initial.title);
        var $backdrop = $('<div class="orgcharts-modal-backdrop">');
        var $modal = $('<div class="orgcharts-modal" role="dialog" aria-modal="true">');

        $modal.append($('<h3>').text(isEdit ? (i18n.editNode || 'Edit Node') : (i18n.addNode || 'Add Node')));

        var $shapeSelect = $('<select class="orgcharts-inp-shape">')
            .append($('<option value="rounded">').text(i18n.shapeRounded || 'Arredondado padrão (8px)'))
            .append($('<option value="square">').text(i18n.shapeSquare || 'Retangular / Quadrado (0px)'))
            .append($('<option value="pill">').text(i18n.shapePill || 'Pílula / Arredondamento lateral total'))
            .val(initial.box_shape || 'rounded');

        var $shapeField = $('<div class="orgcharts-field">')
            .append($('<label>').text(i18n.boxShape || 'Formato da Caixa'))
            .append($shapeSelect);

        var $topTitleField = $('<div class="orgcharts-field">')
            .append($('<label>').text(i18n.topTitle || 'Etiqueta / Sigla Superior'))
            .append($('<input type="text" class="orgcharts-inp-top-title">').val(initial.top_title || ''));

        var $topStyleSelect = $('<select class="orgcharts-inp-top-style">')
            .append($('<option value="tab">').text(i18n.topStyleTab || 'Aba centralizada no topo'))
            .append($('<option value="full">').text(i18n.topStyleFull || 'Faixa superior largura total'))
            .val(initial.top_style || 'tab');

        var $topStyleField = $('<div class="orgcharts-field">')
            .append($('<label>').text(i18n.topStyle || 'Estilo da Etiqueta Superior'))
            .append($topStyleSelect);

        var $titleField = $('<div class="orgcharts-field">')
            .append($('<label>').text(i18n.title || 'Title'))
            .append($('<input type="text" class="orgcharts-inp-title">').val(initial.title || ''));

        var $subField = $('<div class="orgcharts-field">')
            .append($('<label>').text(i18n.subtitle || 'Subtitle'))
            .append($('<textarea rows="2" class="orgcharts-inp-sub">').val(initial.subtitle || ''));

        var $urlField = $('<div class="orgcharts-field">')
            .append($('<label>').text(i18n.url || 'URL de Destino (Opcional)'))
            .append($('<input type="url" class="orgcharts-inp-url" placeholder="https://...">').val(initial.url || ''));

        var $targetSelect = $('<select class="orgcharts-inp-target">')
            .append($('<option value="_self">').text(i18n.targetSelf || 'Mesma aba (_self)'))
            .append($('<option value="_blank">').text(i18n.targetBlank || 'Nova aba (_blank)'))
            .val(initial.url_target || '_self');

        var $targetField = $('<div class="orgcharts-field">')
            .append($('<label>').text(i18n.urlTarget || 'Abrir link em'))
            .append($targetSelect);

        var $roleSelect = $('<select class="orgcharts-inp-role">')
            .append($('<option value="standard">').text(i18n.roleStandard || 'Padrão'))
            .append($('<option value="staff-left">').text(i18n.roleStaffLeft || 'Staff à Esquerda'))
            .append($('<option value="staff-right">').text(i18n.roleStaffRight || 'Staff à Direita'))
            .val(initial.node_role || 'standard');

        var $roleField = $('<div class="orgcharts-field">')
            .append($('<label>').text(i18n.nodeRole || 'Posição'))
            .append($roleSelect);

        var $dirSelect = $('<select class="orgcharts-inp-dir">')
            .append($('<option value="horizontal">').text(i18n.dirHorizontal || 'Horizontal'))
            .append($('<option value="vertical">').text(i18n.dirVertical || 'Vertical'))
            .val(initial.children_dir || 'horizontal');

        var $dirField = $('<div class="orgcharts-field">')
            .append($('<label>').text(i18n.childrenDir || 'Disposição dos Filhos'))
            .append($dirSelect);

        var $colors = $('<div class="orgcharts-colors-row">');
        var $bgInp = $('<input type="text" class="orgcharts-inp-bg">').val(initial.bg_color || '#2271b1');
        var $txtInp = $('<input type="text" class="orgcharts-inp-txt">').val(initial.text_color || '#ffffff');
        var $borderInp = $('<input type="text" class="orgcharts-inp-border">').val(initial.border_color || '');
        var $topBgInp = $('<input type="text" class="orgcharts-inp-top-bg">').val(initial.top_bg_color || '#e69f00');

        $colors.append(
            $('<div class="orgcharts-field">').append($('<label>').text(i18n.bgColor || 'Background Color')).append($bgInp),
            $('<div class="orgcharts-field">').append($('<label>').text(i18n.textColor || 'Text Color')).append($txtInp)
        );

        var $borderField = $('<div class="orgcharts-field">')
            .append($('<label>').text(i18n.borderColor || 'Cor da Borda / Filete Lateral (Opcional)'))
            .append($borderInp);

        var $topColorsRow = $('<div class="orgcharts-colors-row">').append(
            $topStyleField,
            $('<div class="orgcharts-field">').append($('<label>').text(i18n.topBgColor || 'Cor da Etiqueta Superior')).append($topBgInp)
        );

        var $footer = $('<div class="orgcharts-modal-footer">');
        var $cancel = $('<button type="button" class="button">').text(i18n.cancel || 'Cancel');
        var $save = $('<button type="button" class="button button-primary">').text(i18n.save || 'Save');

        $footer.append($cancel, $save);
        $modal.append($titleField, $subField, $urlField, $targetField, $shapeField, $roleField, $dirField, $colors, $borderField, $topTitleField, $topColorsRow, $footer);
        $backdrop.append($modal);
        $('body').append($backdrop);

        $bgInp.wpColorPicker();
        $txtInp.wpColorPicker();
        $borderInp.wpColorPicker();
        $topBgInp.wpColorPicker();

        $cancel.on('click', function () {
            $backdrop.remove();
        });

        $save.on('click', function () {
            var titleVal = $.trim($modal.find('.orgcharts-inp-title').val());
            if (!titleVal) {
                window.alert(i18n.titleReq || 'Please enter a title.');
                return;
            }
            onSave({
                top_title: $.trim($modal.find('.orgcharts-inp-top-title').val()),
                top_bg_color: $topBgInp.val() || '#e69f00',
                top_style: $topStyleSelect.val() || 'tab',
                box_shape: $shapeSelect.val() || 'rounded',
                border_color: $borderInp.val() || '',
                title: titleVal,
                subtitle: $.trim($modal.find('.orgcharts-inp-sub').val()),
                url: $.trim($modal.find('.orgcharts-inp-url').val()),
                url_target: $targetSelect.val() || '_self',
                node_role: $roleSelect.val() || 'standard',
                children_dir: $dirSelect.val() || 'horizontal',
                bg_color: $bgInp.val() || '#2271b1',
                text_color: $txtInp.val() || '#ffffff'
            });
            $backdrop.remove();
        });
    }

    /* ---------------------------------------------------------------------
     * CSV & JSON Export / Import
     * ------------------------------------------------------------------ */

    function triggerDownload(filename, content, mimeType) {
        var blob = new Blob([content], { type: mimeType });
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(function () {
            URL.revokeObjectURL(url);
        }, 1000);
    }

    function escapeCsvCell(value, delimiter) {
        var str = value === null || value === undefined ? '' : String(value);
        if (str.indexOf('"') !== -1 || str.indexOf(delimiter) !== -1 || str.indexOf('\n') !== -1 || str.indexOf('\r') !== -1) {
            return '"' + str.replace(/"/g, '""') + '"';
        }
        return str;
    }

    function treeToCsv(nodes) {
        var delimiter = ';';
        var headers = [
            'id', 'parent_id', 'title', 'subtitle', 'top_title',
            'node_role', 'children_dir', 'url', 'url_target',
            'bg_color', 'text_color', 'top_bg_color', 'border_color',
            'box_shape', 'top_style'
        ];
        var lines = [headers.join(delimiter)];
        var counter = 0;

        function walk(list, parentId) {
            if (!Array.isArray(list)) {
                return;
            }
            list.forEach(function (n) {
                var id = String(++counter);
                var row = [
                    id,
                    parentId,
                    n.title || '',
                    n.subtitle || '',
                    n.top_title || '',
                    n.node_role || 'standard',
                    n.children_dir || 'horizontal',
                    n.url || '',
                    n.url_target || '_self',
                    n.bg_color || '#2271b1',
                    n.text_color || '#ffffff',
                    n.top_bg_color || '#e69f00',
                    n.border_color || '',
                    n.box_shape || 'rounded',
                    n.top_style || 'tab'
                ].map(function (c) {
                    return escapeCsvCell(c, delimiter);
                });
                lines.push(row.join(delimiter));
                if (Array.isArray(n.children) && n.children.length) {
                    walk(n.children, id);
                }
            });
        }

        walk(nodes, '');
        return '\uFEFF' + lines.join('\r\n');
    }

    function sampleCsvContent() {
        return '\uFEFF' + [
            'id;parent_id;title;subtitle;top_title;node_role;children_dir;url',
            '1;;Reitoria;Administração Central;RT;standard;horizontal;',
            '2;1;Secretaria Geral;Apoio Executivo;SG;staff-left;horizontal;',
            '3;1;Assessoria Jurídica;Consultoria;AJ;staff-right;horizontal;',
            '4;1;Pró-Reitoria de Graduação;Ensino;PROGRAD;standard;vertical;',
            '5;4;Departamento de Registro;Atendimento Discente;DRCA;standard;horizontal;',
            '6;1;Pró-Reitoria de Administração;Gestão e Finanças;PRA;standard;horizontal;'
        ].join('\r\n');
    }

    function buildPreviewLines(nodes, depth, out) {
        if (!Array.isArray(nodes) || out.length >= 40) {
            return;
        }
        nodes.forEach(function (n) {
            if (out.length >= 40) {
                return;
            }
            var indent = '';
            for (var i = 0; i < depth; i++) {
                indent += '  ';
            }
            var prefix = depth > 0 ? '└─ ' : '';
            var tag = n.top_title ? '[' + stripHtml(n.top_title) + '] ' : '';
            var sub = n.subtitle ? ' — ' + stripHtml(n.subtitle) : '';
            out.push(indent + prefix + tag + stripHtml(n.title) + sub);
            if (Array.isArray(n.children) && n.children.length) {
                buildPreviewLines(n.children, depth + 1, out);
            }
        });
    }

    function openCsvImportModal() {
        var validatedTree = null;
        var $backdrop = $('<div class="orgcharts-modal-backdrop">');
        var $modal = $('<div class="orgcharts-modal orgcharts-modal-wide" role="dialog" aria-modal="true">');

        $modal.append($('<h3>').text(i18n.csvModalTitle || 'Importar Organograma via CSV'));
        $modal.append($('<p class="description">').text(i18n.csvHelp || ''));

        var $tplLink = $('<button type="button" class="button button-small">')
            .text(i18n.csvDownloadTpl || 'Baixar modelo CSV')
            .on('click', function () {
                triggerDownload('modelo-organograma.csv', sampleCsvContent(), 'text/csv;charset=utf-8');
            });
        $modal.append($('<p>').append($tplLink));

        var $fileInput = $('<input type="file" accept=".csv,.txt,text/csv" class="orgcharts-csv-file">');
        var $fileField = $('<div class="orgcharts-field">')
            .append($('<label>').text(i18n.csvFileLabel || 'Arquivo CSV (.csv)'))
            .append($fileInput);

        var $textInput = $('<textarea rows="6" class="orgcharts-csv-text" placeholder="id;pai;nome;cargo;sigla&#10;1;;Diretoria;Presidência;DIR"></textarea>');
        var $textField = $('<div class="orgcharts-field">')
            .append($('<label>').text(i18n.csvPasteLabel || 'Ou cole o texto CSV diretamente'))
            .append($textInput);

        var $resultBox = $('<div class="orgcharts-csv-result" hidden></div>');

        var $cancel = $('<button type="button" class="button">').text(i18n.cancel || 'Cancel');
        var $validate = $('<button type="button" class="button">').text(i18n.csvValidateBtn || 'Validar e Pré-visualizar');
        var $apply = $('<button type="button" class="button button-primary">').text(i18n.csvApplyBtn || 'Confirmar Importação').prop('disabled', true);

        var $footer = $('<div class="orgcharts-modal-footer">').append($cancel, $validate, $apply);
        $modal.append($fileField, $textField, $resultBox, $footer);
        $backdrop.append($modal);
        $('body').append($backdrop);

        $cancel.on('click', function () {
            $backdrop.remove();
        });

        $validate.on('click', function () {
            var file = $fileInput[0].files && $fileInput[0].files[0];
            var text = $.trim($textInput.val());

            if (!file && !text) {
                window.alert(i18n.csvNoInput || 'Selecione um arquivo CSV ou cole o texto.');
                return;
            }

            var fd = new FormData();
            fd.append('action', 'orgcharts_parse_csv');
            fd.append('nonce', cfg.csvNonce || '');
            fd.append('post_id', String(cfg.postId || 0));
            if (file) {
                fd.append('csv_file', file);
            } else {
                fd.append('csv_text', text);
            }

            validatedTree = null;
            $apply.prop('disabled', true);
            $validate.prop('disabled', true);
            $resultBox.prop('hidden', false).html('<p>' + (i18n.csvValidating || 'Validando CSV...') + '</p>');

            $.ajax({
                url: cfg.ajaxUrl,
                type: 'POST',
                data: fd,
                processData: false,
                contentType: false
            }).done(function (resp) {
                $validate.prop('disabled', false);
                if (!resp || !resp.success || !resp.data) {
                    var errMsg = (resp && resp.data && resp.data.message) || i18n.csvAjaxError || 'Falha ao validar CSV.';
                    $resultBox.html($('<div class="orgcharts-csv-errors">').text(errMsg));
                    return;
                }

                var data = resp.data;
                $resultBox.empty();

                if (data.errors && data.errors.length) {
                    var $errBox = $('<div class="orgcharts-csv-errors">');
                    $errBox.append($('<strong>').text(i18n.csvErrorsTitle || 'Erros bloqueantes encontrados:'));
                    var $ul = $('<ul>');
                    data.errors.forEach(function (msg) {
                        $ul.append($('<li>').text(msg));
                    });
                    $errBox.append($ul);
                    $resultBox.append($errBox);
                }

                if (data.warnings && data.warnings.length) {
                    var $warnBox = $('<div class="orgcharts-csv-warnings">');
                    $warnBox.append($('<strong>').text(i18n.csvWarnTitle || 'Avisos:'));
                    var $wul = $('<ul>');
                    data.warnings.forEach(function (msg) {
                        $wul.append($('<li>').text(msg));
                    });
                    $warnBox.append($wul);
                    $resultBox.append($warnBox);
                }

                if (data.ok && Array.isArray(data.tree)) {
                    validatedTree = data.tree;
                    $apply.prop('disabled', false);
                    /* translators: 1: number of nodes, 2: number of roots, 3: maximum depth, 4: delimiter */
                    var summary = sprintfI18n(
                        i18n.csvReadySummary || 'CSV válido: %1$d nós, %2$d raiz(es), profundidade máxima %3$d (delimitador "%4$s").',
                        data.stats.nodes,
                        data.stats.roots,
                        data.stats.max_depth,
                        data.delimiter === '\t' ? 'TAB' : data.delimiter
                    );

                    $resultBox.prepend($('<div class="orgcharts-csv-ok">').text(summary));

                    var previewLines = [];
                    buildPreviewLines(data.tree, 0, previewLines);
                    if (data.stats.nodes > previewLines.length) {
                        previewLines.push('... (+' + (data.stats.nodes - previewLines.length) + ')');
                    }
                    $resultBox.append($('<pre class="orgcharts-csv-preview">').text(previewLines.join('\n')));
                }
            }).fail(function () {
                $validate.prop('disabled', false);
                $resultBox.html($('<div class="orgcharts-csv-errors">').text(i18n.csvAjaxError || 'Falha ao validar CSV no servidor.'));
            });
        });

        $apply.on('click', function () {
            if (!validatedTree) {
                return;
            }
            recordSnapshot();
            treeData = validatedTree;
            saveData();
            renderTree();
            $backdrop.remove();
        });
    }

    function normalizeImportedNodes(nodes) {
        if (!Array.isArray(nodes)) {
            return [];
        }
        return nodes.filter(function (n) {
            return n && typeof n === 'object';
        }).map(function (n) {
            return {
                top_title: typeof n.top_title === 'string' ? n.top_title : '',
                top_bg_color: typeof n.top_bg_color === 'string' && n.top_bg_color ? n.top_bg_color : '#e69f00',
                top_style: n.top_style === 'full' ? 'full' : 'tab',
                box_shape: (n.box_shape === 'square' || n.box_shape === 'pill') ? n.box_shape : 'rounded',
                border_color: typeof n.border_color === 'string' ? n.border_color : '',
                title: typeof n.title === 'string' ? n.title : '',
                subtitle: typeof n.subtitle === 'string' ? n.subtitle : '',
                url: typeof n.url === 'string' ? n.url : '',
                url_target: n.url_target === '_blank' ? '_blank' : '_self',
                bg_color: typeof n.bg_color === 'string' && n.bg_color ? n.bg_color : '#2271b1',
                text_color: typeof n.text_color === 'string' && n.text_color ? n.text_color : '#ffffff',
                node_role: (n.node_role === 'staff-left' || n.node_role === 'staff-right') ? n.node_role : 'standard',
                children_dir: n.children_dir === 'vertical' ? 'vertical' : 'horizontal',
                custom_x: typeof n.custom_x === 'number' ? n.custom_x : null,
                custom_y: typeof n.custom_y === 'number' ? n.custom_y : null,
                children: normalizeImportedNodes(n.children)
            };
        });
    }

    function applyThemePaletteToTree(themeKey) {
        var theme = themes[themeKey];
        if (!theme || !Array.isArray(theme.levels) || !theme.levels.length) {
            return false;
        }
        recordSnapshot();

        function tint(nodes, level) {
            if (!Array.isArray(nodes)) {
                return;
            }
            nodes.forEach(function (n) {
                var isStaff = n.node_role === 'staff-left' || n.node_role === 'staff-right';
                var palette = isStaff && theme.staff
                    ? theme.staff
                    : theme.levels[Math.min(level, theme.levels.length - 1)];

                n.bg_color = palette.bg;
                n.text_color = palette.text;
                n.top_bg_color = palette.top;
                n.border_color = palette.border || '';
                if (theme.shape) {
                    n.box_shape = theme.shape;
                }
                if (Array.isArray(n.children) && n.children.length) {
                    tint(n.children, level + 1);
                }
            });
        }

        tint(treeData, 0);
        saveData();
        renderTree();
        return true;
    }

    $(function () {
        if (!$dataField.length) {
            return;
        }
        loadData();
        renderTree();
        updateHistoryButtons();

        var previewHost = document.getElementById('orgcharts-live-preview-host');
        if (previewHost && window.OrgChartsEngine) {
            previewController = window.OrgChartsEngine.mount(previewHost, {
                data: treeData,
                interactive: true,
                snapToGrid: $('#orgcharts-snap-grid').is(':checked'),
                config: {
                    theme: $('#orgcharts-setting-theme').val() || 'custom'
                },
                onChange: function (updatedTree) {
                    var prev = lastSerialized;
                    var next = JSON.stringify(updatedTree);
                    if (prev !== next) {
                        try {
                            recordSnapshot(JSON.parse(prev));
                        } catch (e) {
                            // Ignore malformed snapshot
                        }
                    }
                    treeData = updatedTree;
                    saveData(true);
                    renderTree();
                }
            });
        }

        $('#orgcharts-setting-theme').on('change', function () {
            if (previewController && previewController.setTheme) {
                previewController.setTheme($(this).val());
            }
        });

        $('#orgcharts-preview-toggle-fullscreen').on('click', function () {
            var $wrapper = $('.orgcharts-preview-wrapper');
            var isFull = $wrapper.hasClass('is-fullscreen');
            if (!isFull) {
                $wrapper.addClass('is-fullscreen');
                $('body').addClass('orgcharts-admin-body-fullscreen');
                $(this).html('<span class="dashicons dashicons-editor-contract"></span> ' + (i18n.exitFullscreen || 'Sair da Tela Cheia'));
            } else {
                $wrapper.removeClass('is-fullscreen');
                $('body').removeClass('orgcharts-admin-body-fullscreen');
                $(this).html('<span class="dashicons dashicons-editor-expand"></span> ' + (i18n.fullscreen || 'Tela Cheia'));
            }
            if (window.OrgChartsEngine && window.OrgChartsEngine.refreshAll) {
                setTimeout(function () {
                    window.OrgChartsEngine.refreshAll();
                }, 60);
            }
        });

        $('#orgcharts-undo').on('click', undo);
        $('#orgcharts-redo').on('click', redo);

        $(document).on('keydown', function (e) {
            if (e.key === 'Escape') {
                var $wrapper = $('.orgcharts-preview-wrapper');
                if ($wrapper.hasClass('is-fullscreen')) {
                    $wrapper.removeClass('is-fullscreen');
                    $('body').removeClass('orgcharts-admin-body-fullscreen');
                    $('#orgcharts-preview-toggle-fullscreen').html('<span class="dashicons dashicons-editor-expand"></span> ' + (i18n.fullscreen || 'Tela Cheia'));
                    if (window.OrgChartsEngine && window.OrgChartsEngine.refreshAll) {
                        setTimeout(function () {
                            window.OrgChartsEngine.refreshAll();
                        }, 60);
                    }
                    return;
                }

                var $openModal = $('.orgcharts-modal-backdrop').last();
                if ($openModal.length) {
                    $openModal.remove();
                }
                return;
            }

            if ($('.orgcharts-modal-backdrop').length) {
                return;
            }

            var tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : '';
            if (tag === 'input' || tag === 'textarea' || tag === 'select' || (e.target && e.target.isContentEditable)) {
                return;
            }

            var isMod = e.ctrlKey || e.metaKey;
            if (!isMod) {
                return;
            }

            var key = (e.key || '').toLowerCase();
            if (key === 'z' && !e.shiftKey) {
                if (historyPast.length) {
                    e.preventDefault();
                    undo();
                }
            } else if ((key === 'z' && e.shiftKey) || key === 'y') {
                if (historyFuture.length) {
                    e.preventDefault();
                    redo();
                }
            }
        });

        $('#orgcharts-snap-grid').on('change', function () {
            if (previewController) {
                previewController.setSnap($(this).is(':checked'));
            }
        });

        $('#orgcharts-reset-positions').on('click', function () {
            if (!window.confirm(i18n.confirmReset || 'Reset custom positions?')) {
                return;
            }
            recordSnapshot();
            clearCustomPositions(treeData);
            saveData();
            renderTree();
        });

        $('#orgcharts-add-node').on('click', function () {
            openModal({
                top_title: '',
                top_bg_color: '#e69f00',
                top_style: 'tab',
                box_shape: 'rounded',
                border_color: '',
                title: '',
                subtitle: '',
                url: '',
                url_target: '_self',
                node_role: 'standard',
                children_dir: 'horizontal',
                bg_color: '#2271b1',
                text_color: '#ffffff'
            }, function (created) {
                recordSnapshot();
                created.custom_x = null;
                created.custom_y = null;
                created.children = [];
                treeData.push(created);
                saveData();
                renderTree();
            });
        });

        $('#orgcharts-toggle-validator').on('click', function () {
            runValidator(true);
        });

        $('#orgcharts-import-csv').on('click', openCsvImportModal);

        $('#orgcharts-export-csv').on('click', function () {
            var fileId = cfg.postId ? ('organograma-' + cfg.postId + '.csv') : 'organograma.csv';
            triggerDownload(fileId, treeToCsv(treeData), 'text/csv;charset=utf-8');
        });

        $('#orgcharts-export-json').on('click', function () {
            var payload = {
                format: 'org-charts-backup',
                version: '2.3.0',
                exported_at: new Date().toISOString(),
                tree: treeData
            };
            var fileId = cfg.postId ? ('organograma-' + cfg.postId + '.json') : 'organograma.json';
            triggerDownload(fileId, JSON.stringify(payload, null, 2), 'application/json;charset=utf-8');
        });

        $('#orgcharts-import-json').on('click', function () {
            var $input = $('<input type="file" accept=".json,application/json" style="display:none;">');
            $('body').append($input);
            $input.on('change', function () {
                var file = this.files && this.files[0];
                $input.remove();
                if (!file) {
                    return;
                }
                var reader = new FileReader();
                reader.onload = function () {
                    try {
                        var parsed = JSON.parse(String(reader.result || ''));
                        var rawNodes = Array.isArray(parsed) ? parsed : (parsed && Array.isArray(parsed.tree) ? parsed.tree : null);
                        if (!rawNodes || !rawNodes.length) {
                            window.alert(i18n.jsonInvalid || 'Arquivo JSON inválido.');
                            return;
                        }
                        recordSnapshot();
                        treeData = normalizeImportedNodes(rawNodes);
                        saveData();
                        renderTree();
                        window.alert(i18n.jsonImported || 'Backup JSON importado!');
                    } catch (err) {
                        window.alert(i18n.jsonInvalid || 'Arquivo JSON inválido.');
                    }
                };
                reader.readAsText(file, 'utf-8');
            });
            $input.trigger('click');
        });

        $('#orgcharts-apply-theme').on('click', function () {
            var themeKey = $('#orgcharts-setting-theme').val();
            if (!themeKey || themeKey === 'custom' || !themes[themeKey] || !themes[themeKey].levels) {
                window.alert(i18n.selectTheme || 'Selecione um tema institucional primeiro.');
                return;
            }
            if (!window.confirm(i18n.confirmTheme || 'Aplicar a paleta deste tema aos nós?')) {
                return;
            }
            applyThemePaletteToTree(themeKey);
        });

        $('#orgcharts-copy-shortcode').on('click', function () {
            var $btn = $(this);
            var text = $('#orgcharts-shortcode-code').text();
            if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(text);
            }
            $btn.text(i18n.copied || 'Copied!');
            setTimeout(function () {
                $btn.text(i18n.copy || 'Copy shortcode');
            }, 1800);
        });
    });
})(jQuery);
