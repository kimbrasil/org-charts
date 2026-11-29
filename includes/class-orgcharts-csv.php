<?php
/**
 * Native PHP CSV parser, validator and tree builder for Organogramas.
 *
 * Uses str_getcsv(), auto-detects delimiters (, ; \t), strips UTF-8 BOM,
 * accepts flexible PT-BR / EN column aliases, and reports duplicate IDs,
 * missing parents (orphans), self-references, and hierarchical cycles.
 */

if ( ! defined( 'ABSPATH' ) ) {
    exit;
}

final class OrgCharts_CSV {

    /**
     * Canonical column order used for export and sample templates.
     *
     * @return string[]
     */
    public static function canonical_headers() {
        return [
            'id',
            'parent_id',
            'title',
            'subtitle',
            'top_title',
            'node_role',
            'children_dir',
            'url',
            'url_target',
            'bg_color',
            'text_color',
            'top_bg_color',
            'border_color',
            'box_shape',
            'top_style',
        ];
    }

    /**
     * Parse raw CSV content into a validated hierarchical tree.
     *
     * @param string $content Raw CSV text.
     * @return array{
     *   ok: bool,
     *   delimiter: string,
     *   headers: string[],
     *   mapped: array<string, int>,
     *   stats: array{rows: int, nodes: int, roots: int, max_depth: int},
     *   errors: string[],
     *   warnings: string[],
     *   tree: array<int, array<string, mixed>>
     * }
     */
    public static function parse_and_build($content) {
        $errors   = [];
        $warnings = [];

        if (!is_string($content)) {
            $content = '';
        }

        // Strip UTF-8 BOM if present.
        if (strncmp($content, "\xEF\xBB\xBF", 3) === 0) {
            $content = substr($content, 3);
        }

        // Normalize line endings.
        $content = str_replace(["\r\n", "\r"], "\n", $content);
        $trimmed = trim($content);

        if ($trimmed === '') {
            return self::empty_result(',', [__('The CSV file is empty.', 'org-charts')]);
        }

        $lines = explode("\n", $trimmed);
        if (empty($lines)) {
            return self::empty_result(',', [__('The CSV file is empty.', 'org-charts')]);
        }

        $first_line = $lines[0];
        $delimiter  = self::detect_delimiter($first_line);

        $raw_headers = str_getcsv($first_line, $delimiter, '"', '\\');
        if (!is_array($raw_headers) || empty($raw_headers)) {
            return self::empty_result($delimiter, [__('Could not read the CSV header row.', 'org-charts')]);
        }

        $headers    = array_map(static function ($h) {
            return trim((string) $h);
        }, $raw_headers);
        $column_map = self::map_columns($headers);

        if (!isset($column_map['id'])) {
            $errors[] = __('Required column "id" was not found in the CSV header.', 'org-charts');
        }
        if (!isset($column_map['title'])) {
            $errors[] = __('Required column "title" (or "nome"/"titulo"/"setor") was not found in the CSV header.', 'org-charts');
        }

        if (!empty($errors)) {
            return [
                'ok'        => false,
                'delimiter' => $delimiter,
                'headers'   => $headers,
                'mapped'    => $column_map,
                'stats'     => ['rows' => 0, 'nodes' => 0, 'roots' => 0, 'max_depth' => 0],
                'errors'    => $errors,
                'warnings'  => $warnings,
                'tree'      => [],
            ];
        }

        $rows       = [];
        $id_to_line = [];
        $total_lines = count($lines);

        for ($i = 1; $i < $total_lines; $i++) {
            $line_num = $i + 1;
            $line_str = trim($lines[$i]);
            if ($line_str === '') {
                continue;
            }

            $row = str_getcsv($lines[$i], $delimiter, '"', '\\');
            if (!is_array($row) || self::is_blank_row($row)) {
                continue;
            }

            $id        = self::cell($row, $column_map, 'id');
            $parent_id = self::cell($row, $column_map, 'parent_id');
            $title     = self::cell($row, $column_map, 'title');
            $subtitle  = self::cell($row, $column_map, 'subtitle');
            $top_title = self::cell($row, $column_map, 'top_title');

            if ($id === '') {
                /* translators: %d: line number */
                $errors[] = sprintf(__('Line %d: missing required "id" value.', 'org-charts'), $line_num);
                continue;
            }

            if (isset($id_to_line[$id])) {
                /* translators: 1: line number, 2: node ID, 3: previous line number */
                $errors[] = sprintf(
                    __('Line %1$d: duplicate ID "%2$s" (already defined on line %3$d).', 'org-charts'),
                    $line_num,
                    $id,
                    $id_to_line[$id]
                );
                continue;
            }

            if ($parent_id !== '' && $parent_id === $id) {
                /* translators: 1: line number, 2: node ID */
                $errors[] = sprintf(
                    __('Line %1$d: node "%2$s" cannot be its own parent.', 'org-charts'),
                    $line_num,
                    $id
                );
                continue;
            }

            if ($title === '') {
                /* translators: 1: line number, 2: node ID */
                $warnings[] = sprintf(__('Line %1$d (ID "%2$s"): empty title; using ID as fallback.', 'org-charts'), $line_num, $id);
                $title      = $id;
            }

            $url = self::cell($row, $column_map, 'url');
            if ($url !== '' && !self::is_valid_url_syntax($url)) {
                /* translators: 1: line number, 2: node ID, 3: invalid URL */
                $warnings[] = sprintf(__('Line %1$d (ID "%2$s"): potentially unsafe or invalid URL "%3$s" was ignored.', 'org-charts'), $line_num, $id, $url);
                $url        = '';
            }

            $bg_color     = self::normalize_hex(self::cell($row, $column_map, 'bg_color'), '#2271b1');
            $text_color   = self::normalize_hex(self::cell($row, $column_map, 'text_color'), '#ffffff');
            $top_bg_color = self::normalize_hex(self::cell($row, $column_map, 'top_bg_color'), '#e69f00');
            $border_color = self::normalize_hex(self::cell($row, $column_map, 'border_color'), '');

            $id_to_line[$id] = $line_num;
            $rows[$id]       = [
                'line'      => $line_num,
                'id'        => $id,
                'parent_id' => $parent_id,
                'node'      => [
                    'top_title'    => $top_title,
                    'top_bg_color' => $top_bg_color,
                    'top_style'    => self::normalize_top_style(self::cell($row, $column_map, 'top_style')),
                    'box_shape'    => self::normalize_box_shape(self::cell($row, $column_map, 'box_shape')),
                    'border_color' => $border_color,
                    'title'        => $title,
                    'subtitle'     => $subtitle,
                    'url'          => $url,
                    'url_target'   => self::normalize_target(self::cell($row, $column_map, 'url_target')),
                    'bg_color'     => $bg_color,
                    'text_color'   => $text_color,
                    'node_role'    => self::normalize_role(self::cell($row, $column_map, 'node_role')),
                    'children_dir' => self::normalize_dir(self::cell($row, $column_map, 'children_dir')),
                    'custom_x'     => null,
                    'custom_y'     => null,
                    'children'     => [],
                ],
            ];
        }

        if (empty($rows) && empty($errors)) {
            $errors[] = __('No data rows were found in the CSV file.', 'org-charts');
        }

        // Check missing parents (orphans).
        foreach ($rows as $id => &$entry) {
            $pid = $entry['parent_id'];
            if ($pid !== '' && !isset($rows[$pid])) {
                /* translators: 1: line number, 2: node ID, 3: parent ID */
                $warnings[] = sprintf(
                    __('Line %1$d (ID "%2$s"): parent "%3$s" does not exist. Node will be promoted to root.', 'org-charts'),
                    $entry['line'],
                    $id,
                    $pid
                );
                $entry['parent_id'] = '';
            }
        }
        unset($entry);

        // Detect cycles across parent chains.
        $cycle_reported = [];
        foreach ($rows as $id => $entry) {
            $visited = [];
            $cursor  = $id;
            while ($cursor !== '' && isset($rows[$cursor])) {
                if (isset($visited[$cursor])) {
                    $chain = array_slice(array_keys($visited), array_search($cursor, array_keys($visited), true));
                    $chain[] = $cursor;
                    $sig = $chain;
                    sort($sig);
                    $sig_key = implode('|', $sig);
                    if (!isset($cycle_reported[$sig_key])) {
                        $cycle_reported[$sig_key] = true;
                        /* translators: %s: node cycle chain */
                        $errors[] = sprintf(
                            __('Hierarchical cycle detected: %s.', 'org-charts'),
                            implode(' -> ', $chain)
                        );
                    }
                    break;
                }
                $visited[$cursor] = true;
                $cursor           = $rows[$cursor]['parent_id'];
            }
        }

        if (!empty($errors)) {
            return [
                'ok'        => false,
                'delimiter' => $delimiter,
                'headers'   => $headers,
                'mapped'    => $column_map,
                'stats'     => ['rows' => count($rows), 'nodes' => 0, 'roots' => 0, 'max_depth' => 0],
                'errors'    => $errors,
                'warnings'  => $warnings,
                'tree'      => [],
            ];
        }

        // Build adjacency list preserving original CSV order.
        $children_by_parent = [];
        $root_ids           = [];
        foreach ($rows as $id => $entry) {
            $pid = $entry['parent_id'];
            if ($pid === '') {
                $root_ids[] = $id;
            } else {
                if (!isset($children_by_parent[$pid])) {
                    $children_by_parent[$pid] = [];
                }
                $children_by_parent[$pid][] = $id;
            }
        }

        $max_depth = 0;
        $build = static function ($node_id, $depth) use (&$build, &$rows, &$children_by_parent, &$max_depth) {
            if ($depth > $max_depth) {
                $max_depth = $depth;
            }
            $node = $rows[$node_id]['node'];
            if (!empty($children_by_parent[$node_id])) {
                foreach ($children_by_parent[$node_id] as $child_id) {
                    $node['children'][] = $build($child_id, $depth + 1);
                }
            }
            return $node;
        };

        $tree = [];
        foreach ($root_ids as $rid) {
            $tree[] = $build($rid, 1);
        }

        return [
            'ok'        => true,
            'delimiter' => $delimiter,
            'headers'   => $headers,
            'mapped'    => $column_map,
            'stats'     => [
                'rows'      => count($rows),
                'nodes'     => count($rows),
                'roots'     => count($tree),
                'max_depth' => $max_depth,
            ],
            'errors'    => [],
            'warnings'  => $warnings,
            'tree'      => $tree,
        ];
    }

    /**
     * Detect CSV delimiter from the header line, ignoring characters inside quotes.
     *
     * @param string $header_line
     * @return string
     */
    public static function detect_delimiter($header_line) {
        $candidates = [';', ',', "\t"];
        $counts     = [';' => 0, ',' => 0, "\t" => 0];
        $in_quotes  = false;
        $len        = strlen($header_line);

        for ($i = 0; $i < $len; $i++) {
            $ch = $header_line[$i];
            if ($ch === '"') {
                $in_quotes = !$in_quotes;
                continue;
            }
            if (!$in_quotes && isset($counts[$ch])) {
                $counts[$ch]++;
            }
        }

        $best      = ';';
        $best_hits = -1;
        foreach ($candidates as $cand) {
            if ($counts[$cand] > $best_hits) {
                $best_hits = $counts[$cand];
                $best      = $cand;
            }
        }

        return $best_hits > 0 ? $best : ',';
    }

    /**
     * Map normalized CSV header names to canonical node fields.
     *
     * @param string[] $headers
     * @return array<string, int>
     */
    private static function map_columns(array $headers) {
        $aliases = [
            'id'           => ['id', 'codigo', 'cod', 'identificador', 'node_id'],
            'parent_id'    => ['parent_id', 'pai', 'id_pai', 'parent', 'superior', 'unidade_pai', 'pai_id'],
            'title'        => ['title', 'titulo', 'nome', 'unidade', 'departamento', 'orgao'],
            'subtitle'     => ['subtitle', 'subtitulo', 'cargo', 'descricao', 'funcao_desc', 'responsavel', 'ocupante'],
            'top_title'    => ['top_title', 'sigla', 'etiqueta', 'topo', 'codigo_curto', 'tag', 'setor'],
            'node_role'    => ['node_role', 'papel', 'tipo', 'posicao', 'role'],
            'children_dir' => ['children_dir', 'direcao', 'filhos', 'layout', 'orientacao'],
            'url'          => ['url', 'link', 'site'],
            'url_target'   => ['url_target', 'alvo', 'target'],
            'bg_color'     => ['bg_color', 'cor_fundo', 'cor', 'fundo'],
            'text_color'   => ['text_color', 'cor_texto', 'texto'],
            'top_bg_color' => ['top_bg_color', 'cor_sigla', 'cor_topo', 'cor_etiqueta'],
            'border_color' => ['border_color', 'cor_borda', 'borda'],
            'box_shape'    => ['box_shape', 'formato', 'forma'],
            'top_style'    => ['top_style', 'estilo_topo', 'estilo_etiqueta'],
        ];

        $normalized = [];
        foreach ($headers as $idx => $h) {
            $normalized[$idx] = self::normalize_header($h);
        }

        $map = [];
        foreach ($aliases as $canonical => $accepted) {
            foreach ($accepted as $alias) {
                $found = array_search($alias, $normalized, true);
                if ($found !== false) {
                    $map[$canonical] = $found;
                    break;
                }
            }
        }

        // If CSV uses only "setor" without "title"/"nome", use "setor" as title.
        if (!isset($map['title'])) {
            $setor_idx = array_search('setor', $normalized, true);
            if ($setor_idx !== false) {
                $map['title'] = $setor_idx;
                if (isset($map['top_title']) && $map['top_title'] === $setor_idx) {
                    unset($map['top_title']);
                }
            }
        }

        return $map;
    }

    private static function normalize_header($value) {
        $value = strtolower(trim((string) $value));
        $map   = [
            'á' => 'a', 'à' => 'a', 'â' => 'a', 'ã' => 'a', 'ä' => 'a',
            'é' => 'e', 'è' => 'e', 'ê' => 'e', 'ë' => 'e',
            'í' => 'i', 'ì' => 'i', 'î' => 'i', 'ï' => 'i',
            'ó' => 'o', 'ò' => 'o', 'ô' => 'o', 'õ' => 'o', 'ö' => 'o',
            'ú' => 'u', 'ù' => 'u', 'û' => 'u', 'ü' => 'u',
            'ç' => 'c',
        ];
        $value = strtr($value, $map);
        $value = preg_replace('/[^a-z0-9]+/', '_', $value);
        return trim((string) $value, '_');
    }

    private static function is_blank_row(array $row) {
        foreach ($row as $cell) {
            if (trim((string) $cell) !== '') {
                return false;
            }
        }
        return true;
    }

    private static function cell(array $row, array $map, $field) {
        if (!isset($map[$field])) {
            return '';
        }
        $idx = $map[$field];
        return isset($row[$idx]) ? trim((string) $row[$idx]) : '';
    }

    private static function normalize_role($val) {
        $v = self::normalize_header($val);
        if (in_array($v, ['staff_left', 'esquerda', 'staff_esquerda', 'assessoria_esquerda'], true)) {
            return 'staff-left';
        }
        if (in_array($v, ['staff_right', 'direita', 'staff_direita', 'assessoria_direita'], true)) {
            return 'staff-right';
        }
        return 'standard';
    }

    private static function normalize_dir($val) {
        $v = self::normalize_header($val);
        if (in_array($v, ['vertical', 'v', 'lista', 'pilha'], true)) {
            return 'vertical';
        }
        return 'horizontal';
    }

    private static function normalize_target($val) {
        $v = self::normalize_header($val);
        if (in_array($v, ['blank', 'nova', 'nova_aba', 'new'], true)) {
            return '_blank';
        }
        return '_self';
    }

    private static function normalize_box_shape($val) {
        $v = self::normalize_header($val);
        if (in_array($v, ['square', 'quadrado', 'retangular'], true)) {
            return 'square';
        }
        if (in_array($v, ['pill', 'pilula'], true)) {
            return 'pill';
        }
        return 'rounded';
    }

    private static function normalize_top_style($val) {
        $v = self::normalize_header($val);
        if (in_array($v, ['full', 'faixa', 'total'], true)) {
            return 'full';
        }
        return 'tab';
    }

    private static function normalize_hex($val, $default) {
        $val = trim((string) $val);
        if ($val === '') {
            return $default;
        }
        if ($val[0] !== '#') {
            $val = '#' . $val;
        }
        if (preg_match('/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/', $val)) {
            return strtolower($val);
        }
        return $default;
    }

    private static function is_valid_url_syntax($url) {
        $trimmed = trim((string) $url);
        if ($trimmed === '') {
            return true;
        }
        return (bool) preg_match('/^(https?:\/\/|\/|#|\?|mailto:|tel:)/i', $trimmed);
    }

    private static function empty_result($delimiter, array $errors) {
        return [
            'ok'        => false,
            'delimiter' => $delimiter,
            'headers'   => [],
            'mapped'    => [],
            'stats'     => ['rows' => 0, 'nodes' => 0, 'roots' => 0, 'max_depth' => 0],
            'errors'    => $errors,
            'warnings'  => [],
            'tree'      => [],
        ];
    }
}
