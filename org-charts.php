<?php
/**
 * Plugin Name:       Organogramas
 * Description:       Create and display interactive, responsive organizational charts (DIV + real-time SVG connectors + free drag-and-drop) via shortcodes.
 * Version:           2.3.4
 * Author:            Bruno Bicalho - UFMG
 * Text Domain:       org-charts
 * Domain Path:       /languages
 * License:           GPL-2.0+
 * License URI:       http://www.gnu.org/licenses/gpl-2.0.txt
 */

if (!defined('ABSPATH')) {
    exit;
}

define('ORGCHARTS_VERSION', '2.3.4');
define('ORGCHARTS_PLUGIN_DIR', plugin_dir_path(__FILE__));
define('ORGCHARTS_PLUGIN_URL', plugin_dir_url(__FILE__));
define('ORGCHARTS_PLUGIN_BASENAME', plugin_basename(__FILE__));
define('ORGCHARTS_META_KEY', '_orgcharts_data');
define('ORGCHARTS_SETTINGS_KEY', '_orgcharts_settings');
define('ORGCHARTS_LOG_KEY', '_orgcharts_history_log');

require_once ORGCHARTS_PLUGIN_DIR . 'includes/class-orgcharts-csv.php';

final class Org_Charts {

    /** @var Org_Charts|null */
    private static $instance = null;

    public static function instance() {
        if (null === self::$instance) {
            self::$instance = new self();
            self::$instance->init_hooks();
        }
        return self::$instance;
    }

    private function init_hooks() {
        add_action('init', [$this, 'register_post_type']);
        add_action('init', [$this, 'register_shortcode']);

        add_action('admin_menu', [$this, 'add_help_submenu']);
        add_action('add_meta_boxes', [$this, 'register_meta_boxes']);
        add_action('save_post_org_chart', [$this, 'save_org_chart']);
        add_action('admin_enqueue_scripts', [$this, 'enqueue_admin_assets']);

        add_filter('manage_org_chart_posts_columns', [$this, 'add_custom_column']);
        add_action('manage_org_chart_posts_custom_column', [$this, 'render_custom_column'], 10, 2);
        add_filter('post_row_actions', [$this, 'add_duplicate_action'], 10, 2);
        add_action('admin_action_orgcharts_duplicate', [$this, 'handle_duplicate_action']);
        add_action('wp_ajax_orgcharts_parse_csv', [$this, 'handle_ajax_parse_csv']);
    }

    /* ---------------------------------------------------------------------
     * Custom post type
     * ------------------------------------------------------------------ */

    public function register_post_type() {
        $labels = [
            'name'               => __('Org Charts', 'org-charts'),
            'singular_name'      => __('Org Chart', 'org-charts'),
            'menu_name'          => __('Org Charts', 'org-charts'),
            'name_admin_bar'     => __('Org Chart', 'org-charts'),
            'all_items'          => __('All Org Charts', 'org-charts'),
            'add_new_item'       => __('Add New Org Chart', 'org-charts'),
            'add_new'            => __('Add New', 'org-charts'),
            'new_item'           => __('New Org Chart', 'org-charts'),
            'edit_item'          => __('Edit Org Chart', 'org-charts'),
            'update_item'        => __('Update Org Chart', 'org-charts'),
            'view_item'          => __('View Org Chart', 'org-charts'),
            'search_items'       => __('Search Org Charts', 'org-charts'),
            'not_found'          => __('Not found', 'org-charts'),
            'not_found_in_trash' => __('Not found in Trash', 'org-charts'),
        ];

        register_post_type('org_chart', [
            'label'               => __('Org Chart', 'org-charts'),
            'labels'              => $labels,
            'supports'            => ['title'],
            'public'              => false,
            'show_ui'             => true,
            'show_in_menu'        => true,
            'menu_position'       => 25,
            'menu_icon'           => 'dashicons-networking',
            'show_in_nav_menus'   => false,
            'exclude_from_search' => true,
            'publicly_queryable'  => false,
            'has_archive'         => false,
            'capability_type'     => 'post',
            'map_meta_cap'        => true,
            'can_export'          => true,
        ]);
    }

    public function add_help_submenu() {
        add_submenu_page(
            'edit.php?post_type=org_chart',
            __('How to Use', 'org-charts'),
            __('How to Use', 'org-charts'),
            'edit_posts',
            'org-charts-help',
            [$this, 'render_help_page']
        );
    }

    public function render_help_page() {
        include ORGCHARTS_PLUGIN_DIR . 'templates/admin-page.php';
    }

    /* ---------------------------------------------------------------------
     * Meta boxes
     * ------------------------------------------------------------------ */

    public function register_meta_boxes() {
        add_meta_box(
            'orgcharts-builder',
            __('Organizational Chart Builder', 'org-charts'),
            [$this, 'render_meta_box'],
            'org_chart',
            'normal',
            'high'
        );

        add_meta_box(
            'orgcharts-shortcode',
            __('Shortcode', 'org-charts'),
            [$this, 'render_shortcode_box'],
            'org_chart',
            'side',
            'default'
        );

        add_meta_box(
            'orgcharts-settings',
            __('Configurações de Exibição', 'org-charts'),
            [$this, 'render_settings_box'],
            'org_chart',
            'side',
            'default'
        );
    }

    public function get_themes() {
        return [
            'custom' => [
                'label' => __('Personalizado (cores de cada nó)', 'org-charts'),
            ],
            'academic' => [
                'label'  => __('Institucional Acadêmico (Azul/Ouro)', 'org-charts'),
                'shape'  => 'rounded',
                'levels' => [
                    ['bg' => '#1d4e89', 'text' => '#ffffff', 'top' => '#d97706', 'border' => '#0f2e54'],
                    ['bg' => '#2b6cb0', 'text' => '#ffffff', 'top' => '#d97706', 'border' => '#1d4e89'],
                    ['bg' => '#e8f0fa', 'text' => '#102a43', 'top' => '#1d4e89', 'border' => '#2b6cb0'],
                ],
                'staff'  => ['bg' => '#f4f6f8', 'text' => '#1d2327', 'top' => '#64748b', 'border' => '#94a3b8'],
            ],
            'government' => [
                'label'  => __('Setor Público (Verde/Azul)', 'org-charts'),
                'shape'  => 'rounded',
                'levels' => [
                    ['bg' => '#14532d', 'text' => '#ffffff', 'top' => '#ca8a04', 'border' => '#052e16'],
                    ['bg' => '#1e40af', 'text' => '#ffffff', 'top' => '#16a34a', 'border' => '#1e3a8a'],
                    ['bg' => '#ecfdf5', 'text' => '#064e3b', 'top' => '#14532d', 'border' => '#15803d'],
                ],
                'staff'  => ['bg' => '#f8fafc', 'text' => '#1e293b', 'top' => '#1e40af', 'border' => '#64748b'],
            ],
            'neutral' => [
                'label'  => __('Executivo Neutro (Ardósia)', 'org-charts'),
                'shape'  => 'square',
                'levels' => [
                    ['bg' => '#1e293b', 'text' => '#ffffff', 'top' => '#0284c7', 'border' => '#0f172a'],
                    ['bg' => '#334155', 'text' => '#ffffff', 'top' => '#0284c7', 'border' => '#1e293b'],
                    ['bg' => '#f1f5f9', 'text' => '#0f172a', 'top' => '#334155', 'border' => '#475569'],
                ],
                'staff'  => ['bg' => '#ffffff', 'text' => '#1e293b', 'top' => '#64748b', 'border' => '#94a3b8'],
            ],
            'contrast' => [
                'label'  => __('Alto Contraste (Acessibilidade WCAG AAA)', 'org-charts'),
                'shape'  => 'square',
                'levels' => [
                    ['bg' => '#000000', 'text' => '#ffffff', 'top' => '#facc15', 'border' => '#000000'],
                    ['bg' => '#111827', 'text' => '#ffffff', 'top' => '#facc15', 'border' => '#000000'],
                    ['bg' => '#ffffff', 'text' => '#000000', 'top' => '#000000', 'border' => '#000000'],
                ],
                'staff'  => ['bg' => '#ffffff', 'text' => '#000000', 'top' => '#000000', 'border' => '#000000'],
            ],
        ];
    }

    public function get_default_settings() {
        return [
            'theme'           => 'custom',
            'show_search'     => false,
            'collapsible'     => true,
            'show_export'     => false,
            'show_fullscreen' => true,
            'initial_depth'   => 0,
            'version_label'   => '',
            'effective_date'  => '',
        ];
    }

    private function get_chart_settings($post_id) {
        $saved = get_post_meta($post_id, ORGCHARTS_SETTINGS_KEY, true);
        if (!is_array($saved)) {
            $saved = [];
        }
        return array_merge($this->get_default_settings(), $saved);
    }

    private function sanitize_chart_settings($input) {
        $defaults       = $this->get_default_settings();
        $allowed_themes = array_keys($this->get_themes());

        $theme = isset($input['theme']) && in_array($input['theme'], $allowed_themes, true)
            ? $input['theme']
            : $defaults['theme'];

        $depth = isset($input['initial_depth']) ? absint($input['initial_depth']) : 0;
        if ($depth > 20) {
            $depth = 20;
        }

        $effective_date = isset($input['effective_date']) ? sanitize_text_field($input['effective_date']) : '';
        if ($effective_date !== '' && !preg_match('/^\d{4}-\d{2}-\d{2}$/', $effective_date)) {
            $effective_date = '';
        }

        return [
            'theme'           => $theme,
            'show_search'     => !empty($input['show_search']),
            'collapsible'     => !empty($input['collapsible']),
            'show_export'     => !empty($input['show_export']),
            'show_fullscreen' => !empty($input['show_fullscreen']),
            'initial_depth'   => $depth,
            'version_label'   => isset($input['version_label']) ? sanitize_text_field($input['version_label']) : '',
            'effective_date'  => $effective_date,
        ];
    }

    public function render_meta_box($post) {
        wp_nonce_field('orgcharts_save_meta_box', 'orgcharts_meta_box_nonce');

        $data = $this->get_chart_data($post->ID);
        if (empty($data)) {
            $data = [[
                'top_title'    => '',
                'top_bg_color' => '#e69f00',
                'top_style'    => 'tab',
                'box_shape'    => 'rounded',
                'border_color' => '',
                'title'        => __('Diretoria', 'org-charts'),
                'subtitle'     => '',
                'url'          => '',
                'url_target'   => '_self',
                'bg_color'     => '#2271b1',
                'text_color'   => '#ffffff',
                'node_role'    => 'standard',
                'children_dir' => 'horizontal',
                'custom_x'     => null,
                'custom_y'     => null,
                'children'     => [],
            ]];
        }

        $public_css_url = add_query_arg('ver', ORGCHARTS_VERSION, ORGCHARTS_PLUGIN_URL . 'assets/css/public.css');

        printf(
            '<input type="hidden" id="orgcharts-data-field" name="orgcharts_data" value="%s" />',
            esc_attr(wp_json_encode($data, JSON_UNESCAPED_UNICODE))
        );

        echo '<div id="orgcharts-builder" data-public-css="' . esc_url($public_css_url) . '">';
        echo '<div class="orgcharts-toolbar">';
        echo '<div class="orgcharts-toolbar-main">';
        echo '<div class="orgcharts-toolbar-section">';
        echo '<button type="button" class="button button-primary" id="orgcharts-add-node"><span class="dashicons dashicons-plus-alt2"></span> ' . esc_html__('Add Root Node', 'org-charts') . '</button>';
        echo '<div class="orgcharts-button-group">';
        echo '<button type="button" class="button" id="orgcharts-undo" disabled title="' . esc_attr__('Desfazer (Ctrl+Z)', 'org-charts') . '"><span class="dashicons dashicons-undo"></span></button>';
        echo '<button type="button" class="button" id="orgcharts-redo" disabled title="' . esc_attr__('Refazer (Ctrl+Y)', 'org-charts') . '"><span class="dashicons dashicons-redo"></span></button>';
        echo '</div>';
        echo '<button type="button" class="button" id="orgcharts-reset-positions" title="' . esc_attr__('Voltar todas as caixas ao alinhamento automático', 'org-charts') . '"><span class="dashicons dashicons-image-rotate"></span> ' . esc_html__('Resetar Posições', 'org-charts') . '</button>';
        echo '<label class="orgcharts-snap-label" title="' . esc_attr__('Alinhar movimentação das caixas à grade de 10px', 'org-charts') . '"><input type="checkbox" id="orgcharts-snap-grid" checked /> ' . esc_html__('Grade (10px)', 'org-charts') . '</label>';
        echo '</div>';

        echo '<span class="orgcharts-toolbar-spacer"></span>';

        echo '<div class="orgcharts-toolbar-section">';
        echo '<div class="orgcharts-button-group">';
        echo '<button type="button" class="button" id="orgcharts-import-csv" title="' . esc_attr__('Importar de arquivo ou texto CSV', 'org-charts') . '"><span class="dashicons dashicons-upload"></span> ' . esc_html__('Importar CSV', 'org-charts') . '</button>';
        echo '<button type="button" class="button" id="orgcharts-export-csv" title="' . esc_attr__('Exportar dados para CSV', 'org-charts') . '"><span class="dashicons dashicons-download"></span> ' . esc_html__('Exportar CSV', 'org-charts') . '</button>';
        echo '</div>';
        echo '<div class="orgcharts-button-group">';
        echo '<button type="button" class="button" id="orgcharts-import-json" title="' . esc_attr__('Restaurar backup JSON', 'org-charts') . '">' . esc_html__('Importar JSON', 'org-charts') . '</button>';
        echo '<button type="button" class="button" id="orgcharts-export-json" title="' . esc_attr__('Baixar backup JSON completo', 'org-charts') . '">' . esc_html__('Backup JSON', 'org-charts') . '</button>';
        echo '</div>';
        echo '<button type="button" class="button orgcharts-btn-validator" id="orgcharts-toggle-validator" title="' . esc_attr__('Verificar possíveis problemas de consistência ou contraste', 'org-charts') . '"><span class="dashicons dashicons-yes-alt"></span> ' . esc_html__('Validar', 'org-charts') . '</button>';
        echo '</div>';
        echo '</div>';

        echo '<div class="orgcharts-toolbar-sub">';
        echo '<span class="orgcharts-hint">' . esc_html__('Arraste qualquer caixa no preview abaixo para posicionar livremente • Use Ctrl+Z / Ctrl+Y para desfazer/refazer', 'org-charts') . '</span>';
        echo '</div>';
        echo '</div>';

        echo '<div id="orgcharts-validator-box" class="orgcharts-validator" hidden></div>';

        echo '<div class="orgcharts-preview-wrapper">';
        echo '<div class="orgcharts-preview-header">';
        echo '<strong>' . esc_html__('Preview Interativo (Arraste as caixas livremente)', 'org-charts') . '</strong>';
        echo '<button type="button" class="button button-small" id="orgcharts-preview-toggle-fullscreen" title="' . esc_attr__('Visualizar preview em Tela Cheia', 'org-charts') . '"><span class="dashicons dashicons-editor-expand"></span> ' . esc_html__('Tela Cheia', 'org-charts') . '</button>';
        echo '</div>';
        echo '<div id="orgcharts-live-preview-host" class="wporgchart-host" data-css-url="' . esc_url($public_css_url) . '" data-interactive="1"></div>';
        echo '</div>';

        echo '<div class="orgcharts-tree-header"><strong>' . esc_html__('Estrutura Hierárquica (Editar / Adicionar / Clonar / Reordenar / Excluir)', 'org-charts') . '</strong></div>';
        echo '<div id="orgcharts-tree-container"><ul class="orgcharts-tree" id="orgcharts-tree"></ul></div>';
        echo '</div>';
        echo '<p class="orgcharts-legend">' . esc_html__('Supported HTML in title/subtitle: <strong>, <em>, <br>, <a>, <span>, <b>, <i>', 'org-charts') . '</p>';
    }

    public function render_shortcode_box($post) {
        $shortcode = '[custom_org_chart id="' . absint($post->ID) . '"]';
        echo '<p><code id="orgcharts-shortcode-code">' . esc_html($shortcode) . '</code></p>';
        echo '<p><button type="button" class="button" id="orgcharts-copy-shortcode">' . esc_html__('Copy shortcode', 'org-charts') . '</button></p>';
        echo '<p class="description">' . esc_html__('Parâmetros opcionais: theme, search="true", collapse="true", depth="2", export="true", fullscreen="true".', 'org-charts') . '</p>';
    }

    public function render_settings_box($post) {
        $settings = $this->get_chart_settings($post->ID);
        $themes   = $this->get_themes();
        $logs     = get_post_meta($post->ID, ORGCHARTS_LOG_KEY, true);
        if (!is_array($logs)) {
            $logs = [];
        }

        echo '<input type="hidden" name="orgcharts_settings_present" value="1" />';

        echo '<p><label for="orgcharts-setting-theme"><strong>' . esc_html__('Tema institucional', 'org-charts') . '</strong></label><br />';
        echo '<select id="orgcharts-setting-theme" name="orgcharts_settings[theme]" class="widefat">';
        foreach ($themes as $key => $theme) {
            printf(
                '<option value="%s"%s>%s</option>',
                esc_attr($key),
                selected($settings['theme'], $key, false),
                esc_html($theme['label'])
            );
        }
        echo '</select></p>';

        echo '<p><button type="button" class="button widefat" id="orgcharts-apply-theme">' . esc_html__('Aplicar paleta do tema aos nós', 'org-charts') . '</button></p>';

        echo '<p><label><input type="checkbox" name="orgcharts_settings[show_search]" value="1"' . checked($settings['show_search'], true, false) . ' /> ' . esc_html__('Exibir barra de busca', 'org-charts') . '</label></p>';
        echo '<p><label><input type="checkbox" name="orgcharts_settings[collapsible]" value="1"' . checked($settings['collapsible'], true, false) . ' /> ' . esc_html__('Permitir recolher/expandir ramos', 'org-charts') . '</label></p>';
        echo '<p><label><input type="checkbox" name="orgcharts_settings[show_export]" value="1"' . checked($settings['show_export'], true, false) . ' /> ' . esc_html__('Exibir botões Exportar / Imprimir', 'org-charts') . '</label></p>';
        echo '<p><label><input type="checkbox" name="orgcharts_settings[show_fullscreen]" value="1"' . checked($settings['show_fullscreen'], true, false) . ' /> ' . esc_html__('Exibir botão Tela Cheia', 'org-charts') . '</label></p>';

        echo '<p><label for="orgcharts-setting-depth"><strong>' . esc_html__('Níveis abertos inicialmente', 'org-charts') . '</strong></label><br />';
        echo '<input type="number" min="0" max="20" id="orgcharts-setting-depth" name="orgcharts_settings[initial_depth]" value="' . esc_attr((string) $settings['initial_depth']) . '" class="small-text" /> ';
        echo '<span class="description">' . esc_html__('(0 = todos abertos)', 'org-charts') . '</span></p>';

        echo '<hr />';

        echo '<p><label for="orgcharts-setting-version"><strong>' . esc_html__('Versão (opcional)', 'org-charts') . '</strong></label><br />';
        echo '<input type="text" id="orgcharts-setting-version" name="orgcharts_settings[version_label]" value="' . esc_attr($settings['version_label']) . '" placeholder="2026.1" class="widefat" /></p>';

        echo '<p><label for="orgcharts-setting-date"><strong>' . esc_html__('Vigente a partir de (opcional)', 'org-charts') . '</strong></label><br />';
        echo '<input type="date" id="orgcharts-setting-date" name="orgcharts_settings[effective_date]" value="' . esc_attr($settings['effective_date']) . '" class="widefat" /></p>';

        if (!empty($logs)) {
            echo '<hr />';
            echo '<details class="orgcharts-history-log">';
            echo '<summary><strong>' . esc_html__('Histórico recente', 'org-charts') . '</strong> (' . count($logs) . ')</summary>';
            echo '<ul>';
            foreach ($logs as $entry) {
                $date_str = isset($entry['time']) ? (string) $entry['time'] : '';
                $user_str = isset($entry['user']) ? (string) $entry['user'] : '';
                $cnt      = isset($entry['nodes']) ? absint($entry['nodes']) : 0;
                $ver      = !empty($entry['version']) ? ' · v' . (string) $entry['version'] : '';
                /* translators: 1: number of nodes, 2: version suffix */
                $count_text = sprintf(esc_html__('%1$d nós%2$s', 'org-charts'), $cnt, $ver);
                printf(
                    '<li><span>%s</span> — %s (%s)</li>',
                    esc_html($date_str),
                    esc_html($user_str),
                    esc_html($count_text)
                );
            }
            echo '</ul>';
            echo '</details>';
        }
    }

    /* ---------------------------------------------------------------------
     * Saving
     * ------------------------------------------------------------------ */

    public function save_org_chart($post_id) {
        if (!isset($_POST['orgcharts_meta_box_nonce']) ||
            !wp_verify_nonce(sanitize_key(wp_unslash($_POST['orgcharts_meta_box_nonce'])), 'orgcharts_save_meta_box')) {
            return;
        }
        if (defined('DOING_AUTOSAVE') && DOING_AUTOSAVE) {
            return;
        }
        if (!current_user_can('edit_post', $post_id)) {
            return;
        }

        $settings = $this->get_chart_settings($post_id);
        if (isset($_POST['orgcharts_settings_present'])) {
            $raw_settings = isset($_POST['orgcharts_settings']) && is_array($_POST['orgcharts_settings'])
                ? map_deep(wp_unslash($_POST['orgcharts_settings']), 'sanitize_text_field')
                : [];
            $settings = $this->sanitize_chart_settings($raw_settings);
            update_post_meta($post_id, ORGCHARTS_SETTINGS_KEY, $settings);
        }

        if (!isset($_POST['orgcharts_data'])) {
            return;
        }

        // phpcs:ignore WordPress.Security.ValidatedSanitizedInput.InputNotSanitized -- Validated via json_decode and sanitized via sanitize_chart_data.
        $raw = wp_unslash($_POST['orgcharts_data']); // phpcs:ignore WordPress.Security.ValidatedSanitizedInput.InputNotSanitized
        $decoded = json_decode($raw, true);

        if (json_last_error() !== JSON_ERROR_NONE || !is_array($decoded)) {
            return;
        }

        $sanitized = $this->sanitize_chart_data($decoded);
        update_post_meta($post_id, ORGCHARTS_META_KEY, wp_slash(wp_json_encode($sanitized, JSON_UNESCAPED_UNICODE)));

        $this->append_history_log($post_id, $this->count_nodes($sanitized), $settings['version_label']);
    }

    private function append_history_log($post_id, $node_count, $version_label = '') {
        $logs = get_post_meta($post_id, ORGCHARTS_LOG_KEY, true);
        if (!is_array($logs)) {
            $logs = [];
        }

        $user = wp_get_current_user();
        $name = ($user && !empty($user->display_name)) ? $user->display_name : __('Sistema', 'org-charts');

        array_unshift($logs, [
            'time'    => current_time('d/m/Y H:i'),
            'user_id' => $user ? (int) $user->ID : 0,
            'user'    => sanitize_text_field($name),
            'nodes'   => (int) $node_count,
            'version' => sanitize_text_field((string) $version_label),
        ]);

        $logs = array_slice($logs, 0, 10);
        update_post_meta($post_id, ORGCHARTS_LOG_KEY, $logs);
    }

    private function count_nodes($nodes) {
        if (!is_array($nodes)) {
            return 0;
        }
        $total = 0;
        foreach ($nodes as $node) {
            if (!is_array($node)) {
                continue;
            }
            $total++;
            if (!empty($node['children']) && is_array($node['children'])) {
                $total += $this->count_nodes($node['children']);
            }
        }
        return $total;
    }

    private function sanitize_node_url($raw_url) {
        $trimmed = trim((string) $raw_url);
        if ($trimmed === '') {
            return '';
        }
        if (preg_match('/^(\/|#|\?)/', $trimmed)) {
            return sanitize_text_field($trimmed);
        }
        if (!preg_match('/^(https?:\/\/|mailto:|tel:)/i', $trimmed)) {
            return '';
        }
        return esc_url_raw($trimmed, ['http', 'https', 'mailto', 'tel']);
    }

    private function sanitize_chart_data($data) {
        if (!is_array($data)) {
            return [];
        }

        $allowed_roles     = ['standard', 'staff-left', 'staff-right'];
        $allowed_dirs      = ['horizontal', 'vertical'];
        $allowed_targets   = ['_self', '_blank'];
        $allowed_shapes    = ['rounded', 'square', 'pill'];
        $allowed_top_style = ['tab', 'full'];

        $clean = [];
        foreach ($data as $node) {
            if (!is_array($node)) {
                continue;
            }
            $bg        = isset($node['bg_color']) ? sanitize_hex_color($node['bg_color']) : '';
            $top_bg    = isset($node['top_bg_color']) ? sanitize_hex_color($node['top_bg_color']) : '';
            $border_c  = isset($node['border_color']) ? sanitize_hex_color($node['border_color']) : '';
            $text      = isset($node['text_color']) ? sanitize_hex_color($node['text_color']) : '';
            $role      = isset($node['node_role']) && in_array($node['node_role'], $allowed_roles, true) ? $node['node_role'] : 'standard';
            $dir       = isset($node['children_dir']) && in_array($node['children_dir'], $allowed_dirs, true) ? $node['children_dir'] : 'horizontal';
            $target    = isset($node['url_target']) && in_array($node['url_target'], $allowed_targets, true) ? $node['url_target'] : '_self';
            $shape     = isset($node['box_shape']) && in_array($node['box_shape'], $allowed_shapes, true) ? $node['box_shape'] : 'rounded';
            $top_style = isset($node['top_style']) && in_array($node['top_style'], $allowed_top_style, true) ? $node['top_style'] : 'tab';
            $url       = isset($node['url']) ? $this->sanitize_node_url($node['url']) : '';

            $cx = (isset($node['custom_x']) && is_numeric($node['custom_x'])) ? round((float) $node['custom_x'], 2) : null;
            $cy = (isset($node['custom_y']) && is_numeric($node['custom_y'])) ? round((float) $node['custom_y'], 2) : null;

            $item = [
                'top_title'    => isset($node['top_title']) ? wp_kses_post($node['top_title']) : '',
                'top_bg_color' => $top_bg ? $top_bg : '#e69f00',
                'top_style'    => $top_style,
                'box_shape'    => $shape,
                'border_color' => $border_c ? $border_c : '',
                'title'        => isset($node['title']) ? wp_kses_post($node['title']) : '',
                'subtitle'     => isset($node['subtitle']) ? wp_kses_post($node['subtitle']) : '',
                'url'          => $url,
                'url_target'   => $target,
                'bg_color'     => $bg ? $bg : '#2271b1',
                'text_color'   => $text ? $text : '#ffffff',
                'node_role'    => $role,
                'children_dir' => $dir,
                'custom_x'     => $cx,
                'custom_y'     => $cy,
                'children'     => [],
            ];

            if (!empty($node['children']) && is_array($node['children'])) {
                $item['children'] = $this->sanitize_chart_data($node['children']);
            }
            $clean[] = $item;
        }
        return $clean;
    }

    private function get_chart_data($post_id) {
        $raw = get_post_meta($post_id, ORGCHARTS_META_KEY, true);
        if (!$raw) {
            return [];
        }
        $decoded = json_decode($raw, true);
        return is_array($decoded) ? $decoded : [];
    }

    /* ---------------------------------------------------------------------
     * List table helpers
     * ------------------------------------------------------------------ */

    public function add_custom_column($columns) {
        $new = [];
        foreach ($columns as $key => $label) {
            $new[$key] = $label;
            if ('title' === $key) {
                $new['shortcode'] = __('Shortcode', 'org-charts');
            }
        }
        return $new;
    }

    public function render_custom_column($column, $post_id) {
        if ('shortcode' === $column) {
            echo '<code>[custom_org_chart id="' . absint($post_id) . '"]</code>';
        }
    }

    public function add_duplicate_action($actions, $post) {
        if ('org_chart' !== $post->post_type || !current_user_can('edit_posts')) {
            return $actions;
        }
        $url = wp_nonce_url(
            admin_url('admin.php?action=orgcharts_duplicate&post=' . $post->ID),
            'orgcharts_duplicate_' . $post->ID
        );
        $actions['orgcharts_duplicate'] = '<a href="' . esc_url($url) . '">' . esc_html__('Duplicate', 'org-charts') . '</a>';
        return $actions;
    }

    public function handle_duplicate_action() {
        if (!isset($_GET['post'])) {
            wp_die(esc_html__('No chart to duplicate.', 'org-charts'));
        }
        $post_id = absint($_GET['post']);
        check_admin_referer('orgcharts_duplicate_' . $post_id);

        if (!current_user_can('edit_post', $post_id)) {
            wp_die(esc_html__('You are not allowed to duplicate this chart.', 'org-charts'));
        }

        $post = get_post($post_id);
        if (!$post || 'org_chart' !== $post->post_type) {
            wp_die(esc_html__('Invalid chart.', 'org-charts'));
        }

        $new_id = wp_insert_post([
            'post_type'   => 'org_chart',
            'post_status' => 'draft',
            'post_title'  => $post->post_title . ' ' . __('(Copy)', 'org-charts'),
            'post_author' => get_current_user_id(),
        ]);

        if (!is_wp_error($new_id) && $new_id) {
            $meta = get_post_meta($post_id, ORGCHARTS_META_KEY, true);
            if ($meta) {
                update_post_meta($new_id, ORGCHARTS_META_KEY, wp_slash($meta));
            }
            $settings = get_post_meta($post_id, ORGCHARTS_SETTINGS_KEY, true);
            if (is_array($settings)) {
                update_post_meta($new_id, ORGCHARTS_SETTINGS_KEY, $settings);
            }
            wp_safe_redirect(admin_url('post.php?post=' . $new_id . '&action=edit'));
            exit;
        }

        wp_die(esc_html__('Could not duplicate the chart.', 'org-charts'));
    }

    /* ---------------------------------------------------------------------
     * AJAX CSV parser & validator (native fgetcsv)
     * ------------------------------------------------------------------ */

    public function handle_ajax_parse_csv() {
        check_ajax_referer('orgcharts_parse_csv', 'nonce');

        $post_id = isset($_POST['post_id']) ? absint($_POST['post_id']) : 0;
        if ($post_id > 0) {
            if (!current_user_can('edit_post', $post_id)) {
                wp_send_json_error(['message' => __('Você não tem permissão para editar este organograma.', 'org-charts')], 403);
            }
        } elseif (!current_user_can('edit_posts')) {
            wp_send_json_error(['message' => __('Você não tem permissão para importar CSV.', 'org-charts')], 403);
        }

        $content = '';
        if (!empty($_FILES['csv_file']['tmp_name']) && is_uploaded_file(sanitize_text_field(wp_unslash($_FILES['csv_file']['tmp_name'])))) {
            $tmp_file = sanitize_text_field(wp_unslash($_FILES['csv_file']['tmp_name']));
            $size = isset($_FILES['csv_file']['size']) ? (int) $_FILES['csv_file']['size'] : 0;
            if ($size > 2 * 1024 * 1024) {
                wp_send_json_error(['message' => __('O arquivo CSV excede o limite de 2 MB.', 'org-charts')], 400);
            }
            $raw = file_get_contents($tmp_file);
            if ($raw === false) {
                wp_send_json_error(['message' => __('Não foi possível ler o arquivo enviado.', 'org-charts')], 400);
            }
            $content = $raw;
        } elseif (isset($_POST['csv_text'])) {
            $content = sanitize_textarea_field(wp_unslash($_POST['csv_text']));
            if (strlen($content) > 2 * 1024 * 1024) {
                wp_send_json_error(['message' => __('O conteúdo CSV excede o limite de 2 MB.', 'org-charts')], 400);
            }
        } else {
            wp_send_json_error(['message' => __('Nenhum arquivo ou texto CSV foi enviado.', 'org-charts')], 400);
        }

        $result = OrgCharts_CSV::parse_and_build($content);
        if (!empty($result['ok']) && !empty($result['tree'])) {
            $result['tree'] = $this->sanitize_chart_data($result['tree']);
        }

        wp_send_json_success($result);
    }

    /* ---------------------------------------------------------------------
     * Admin assets
     * ------------------------------------------------------------------ */

    public function enqueue_admin_assets($hook) {
        $screen = get_current_screen();
        if (!$screen || 'org_chart' !== $screen->post_type) {
            return;
        }

        wp_enqueue_style('wp-color-picker');
        wp_enqueue_style(
            'orgcharts-admin',
            ORGCHARTS_PLUGIN_URL . 'assets/css/admin.css',
            ['wp-color-picker'],
            ORGCHARTS_VERSION
        );

        wp_enqueue_script(
            'orgcharts-public',
            ORGCHARTS_PLUGIN_URL . 'assets/js/public.js',
            [],
            ORGCHARTS_VERSION,
            true
        );

        wp_enqueue_script(
            'orgcharts-admin',
            ORGCHARTS_PLUGIN_URL . 'assets/js/admin.js',
            ['jquery', 'wp-color-picker', 'orgcharts-public'],
            ORGCHARTS_VERSION,
            true
        );

        global $post;
        $current_post_id = ($post instanceof WP_Post) ? (int) $post->ID : 0;

        wp_localize_script('orgcharts-admin', 'orgchartsAdmin', [
            'ajaxUrl'  => admin_url('admin-ajax.php'),
            'csvNonce' => wp_create_nonce('orgcharts_parse_csv'),
            'postId'   => $current_post_id,
            'themes'   => $this->get_themes(),
            'i18n'     => [
                'addNode'         => __('Add Node', 'org-charts'),
                'editNode'        => __('Edit Node', 'org-charts'),
                'cloneNode'       => __('Clonar ramo', 'org-charts'),
                'moveUp'          => __('Mover para cima', 'org-charts'),
                'moveDown'        => __('Mover para baixo', 'org-charts'),
                'deleteNode'      => __('Excluir nó', 'org-charts'),
                'topTitle'        => __('Etiqueta / Sigla Superior (Opcional — ex: D, CC, SA)', 'org-charts'),
                'topBgColor'      => __('Cor da Etiqueta Superior', 'org-charts'),
                'topStyle'        => __('Estilo da Etiqueta Superior', 'org-charts'),
                'topStyleTab'     => __('Aba centralizada no topo (estilo PRA/UFMG)', 'org-charts'),
                'topStyleFull'    => __('Faixa superior largura total', 'org-charts'),
                'boxShape'        => __('Formato da Caixa', 'org-charts'),
                'shapeRounded'    => __('Arredondado padrão (8px)', 'org-charts'),
                'shapeSquare'     => __('Retangular / Quadrado (0px)', 'org-charts'),
                'shapePill'       => __('Pílula / Arredondamento lateral total', 'org-charts'),
                'borderColor'     => __('Cor da Borda / Filete Lateral (Opcional)', 'org-charts'),
                'title'           => __('Title', 'org-charts'),
                'subtitle'        => __('Subtitle / Description', 'org-charts'),
                'url'             => __('URL de Destino (Opcional)', 'org-charts'),
                'urlTarget'       => __('Abrir link em', 'org-charts'),
                'targetSelf'      => __('Mesma aba (_self)', 'org-charts'),
                'targetBlank'     => __('Nova aba (_blank)', 'org-charts'),
                'nodeRole'        => __('Posição / Ligação deste Nó', 'org-charts'),
                'roleStandard'    => __('Padrão (Hierarquia abaixo do pai)', 'org-charts'),
                'roleStaffLeft'   => __('Assessoria / Staff à Esquerda (ex: Secretaria Geral)', 'org-charts'),
                'roleStaffRight'  => __('Assessoria / Staff à Direita (ex: Assessorias)', 'org-charts'),
                'childrenDir'     => __('Disposição dos Filhos deste Nó', 'org-charts'),
                'dirHorizontal'   => __('Horizontal (Lado a lado)', 'org-charts'),
                'dirVertical'     => __('Vertical (Empilhados em lista à esquerda — ex: Deptos / Núcleos)', 'org-charts'),
                'bgColor'         => __('Background Color', 'org-charts'),
                'textColor'       => __('Text Color', 'org-charts'),
                'cancel'          => __('Cancel', 'org-charts'),
                'save'            => __('Save', 'org-charts'),
                'titleReq'        => __('Please enter a title for the node.', 'org-charts'),
                'confirmDel'      => __('Are you sure you want to delete this node?', 'org-charts'),
                'confirmReset'    => __('Deseja resetar todas as posições personalizadas para o alinhamento automático?', 'org-charts'),
                'confirmTheme'    => __('Aplicar a paleta deste tema sobrescreverá as cores atuais dos nós (você pode desfazer com Ctrl+Z). Continuar?', 'org-charts'),
                'selectTheme'     => __('Selecione um tema institucional (diferente de Personalizado) para aplicar a paleta.', 'org-charts'),
                'fullscreen'      => __('Tela Cheia', 'org-charts'),
                'exitFullscreen'  => __('Sair da Tela Cheia', 'org-charts'),
                'copied'          => __('Copied!', 'org-charts'),
                'copy'            => __('Copy shortcode', 'org-charts'),
                'csvModalTitle'   => __('Importar Organograma via CSV', 'org-charts'),
                'csvHelp'         => __('Envie um arquivo .csv (separado por ";" ou ",") ou cole o conteúdo abaixo. Colunas aceitas: id, pai (parent_id), titulo/nome, subtitulo/cargo, sigla/setor, papel, direcao, url, cor_fundo, cor_texto.', 'org-charts'),
                'csvDownloadTpl'  => __('Baixar modelo CSV', 'org-charts'),
                'csvFileLabel'    => __('Arquivo CSV (.csv)', 'org-charts'),
                'csvPasteLabel'   => __('Ou cole o texto CSV diretamente', 'org-charts'),
                'csvValidateBtn'  => __('Validar e Pré-visualizar', 'org-charts'),
                'csvApplyBtn'     => __('Confirmar Importação', 'org-charts'),
                'csvValidating'   => __('Validando CSV...', 'org-charts'),
                /* translators: 1: number of nodes, 2: number of roots, 3: maximum depth, 4: delimiter */
                'csvReadySummary' => __('CSV válido: %1$d nós, %2$d raiz(es), profundidade máxima %3$d (delimitador "%4$s").', 'org-charts'),
                'csvErrorsTitle'  => __('Erros bloqueantes encontrados:', 'org-charts'),
                'csvWarnTitle'    => __('Avisos:', 'org-charts'),
                'csvNoInput'      => __('Selecione um arquivo CSV ou cole o texto antes de validar.', 'org-charts'),
                'csvAjaxError'    => __('Falha ao validar CSV no servidor.', 'org-charts'),
                'jsonInvalid'     => __('Arquivo JSON inválido. Esperava-se uma lista de nós ou backup válido do Organogramas.', 'org-charts'),
                'jsonImported'    => __('Backup JSON importado! Clique em Salvar/Atualizar para gravar no WordPress (ou Ctrl+Z para desfazer).', 'org-charts'),
                'valTitle'        => __('Validação de consistência', 'org-charts'),
                'valCleanTitle'   => __('Tudo certo na estrutura!', 'org-charts'),
                'valSuccess'      => __('Nenhum problema encontrado. O organograma está consistente e pronto para publicação.', 'org-charts'),
                'valClose'        => __('Fechar', 'org-charts'),
                'valEmptyTitle'   => __('Nó sem título', 'org-charts'),
                'valBadUrl'       => __('URL inválida ou protocolo não suportado', 'org-charts'),
                'valLowContrast'  => __('Baixo contraste de cor (WCAG AA < 4.5:1)', 'org-charts'),
            ],
        ]);
    }

    /* ---------------------------------------------------------------------
     * Shortcode (DIV boxes + real-time SVG connectors in Shadow DOM)
     * ------------------------------------------------------------------ */

    public function register_shortcode() {
        add_shortcode('custom_org_chart', [$this, 'render_shortcode']);
    }

    private function parse_bool_attr($value, $fallback) {
        if ($value === '' || $value === null) {
            return (bool) $fallback;
        }
        $normalized = strtolower(trim((string) $value));
        if (in_array($normalized, ['1', 'true', 'yes', 'sim', 'on'], true)) {
            return true;
        }
        if (in_array($normalized, ['0', 'false', 'no', 'nao', 'não', 'off'], true)) {
            return false;
        }
        return (bool) $fallback;
    }

    public function render_shortcode($atts) {
        $atts = shortcode_atts([
            'id'         => '',
            'class'      => '',
            'theme'      => '',
            'search'     => '',
            'collapse'   => '',
            'depth'      => '',
            'export'     => '',
            'fullscreen' => '',
        ], $atts, 'custom_org_chart');

        $id   = absint($atts['id']);
        $post = $id ? get_post($id) : null;

        if (!$post || 'org_chart' !== $post->post_type) {
            return '<p class="wporgchart-error">' . esc_html__('Chart not found.', 'org-charts') . '</p>';
        }

        $data = $this->get_chart_data($id);
        if (empty($data)) {
            return '<p class="wporgchart-error">' . esc_html__('This chart has no nodes yet.', 'org-charts') . '</p>';
        }

        $settings       = $this->get_chart_settings($id);
        $allowed_themes = array_keys($this->get_themes());

        $theme = $settings['theme'];
        if ($atts['theme'] !== '' && in_array($atts['theme'], $allowed_themes, true)) {
            $theme = $atts['theme'];
        }

        $show_search     = $this->parse_bool_attr($atts['search'], $settings['show_search']);
        $collapsible     = $this->parse_bool_attr($atts['collapse'], $settings['collapsible']);
        $show_export     = $this->parse_bool_attr($atts['export'], $settings['show_export']);
        $show_fullscreen = $this->parse_bool_attr($atts['fullscreen'], !empty($settings['show_fullscreen']));
        $depth           = ($atts['depth'] !== '') ? absint($atts['depth']) : (int) $settings['initial_depth'];

        $css_url = add_query_arg('ver', ORGCHARTS_VERSION, ORGCHARTS_PLUGIN_URL . 'assets/css/public.css');
        wp_enqueue_script('orgcharts-public', ORGCHARTS_PLUGIN_URL . 'assets/js/public.js', [], ORGCHARTS_VERSION, true);

        $host_classes = 'wporgchart-host';
        if (!empty($atts['class'])) {
            $host_classes .= ' ' . sanitize_html_class($atts['class']);
        }

        $config = [
            'title'         => get_the_title($post),
            'theme'         => $theme,
            'search'        => $show_search,
            'collapse'      => $collapsible,
            'depth'         => $depth,
            'export'        => $show_export,
            'fullscreen'    => $show_fullscreen,
            'version'       => $settings['version_label'],
            'effectiveDate' => $settings['effective_date'],
            'i18n'          => [
                /* translators: %s: chart title */
                'regionLabel'    => sprintf(__('Organograma: %s', 'org-charts'), get_the_title($post)),
                'searchLabel'    => __('Buscar no organograma...', 'org-charts'),
                'searchClear'    => __('Limpar busca', 'org-charts'),
                'prevMatch'      => __('Resultado anterior', 'org-charts'),
                'nextMatch'      => __('Próximo resultado', 'org-charts'),
                'noMatches'      => __('Nenhum resultado', 'org-charts'),
                'expandAll'      => __('Expandir tudo', 'org-charts'),
                'collapseAll'    => __('Recolher', 'org-charts'),
                'exportPng'      => __('PNG', 'org-charts'),
                'exportSvg'      => __('SVG', 'org-charts'),
                'printPdf'       => __('Imprimir / PDF', 'org-charts'),
                'fullscreen'     => __('Tela cheia', 'org-charts'),
                'exitFullscreen' => __('Sair da tela cheia', 'org-charts'),
                'viewChartMobile'=> __('Visualizar organograma', 'org-charts'),
                'closeViewMobile'=> __('Fechar visualização', 'org-charts'),
                'expandBranch'   => __('Expandir subunidades', 'org-charts'),
                'collapseBranch' => __('Recolher subunidades', 'org-charts'),
                'versionPrefix'  => __('Versão', 'org-charts'),
                'effectiveFrom'  => __('Vigente desde', 'org-charts'),
                'levelLabel'     => __('Nível', 'org-charts'),
                'collapsedInfo'  => __('recolhido', 'org-charts'),
                'srTreeTitle'    => __('Estrutura textual do organograma', 'org-charts'),
            ],
        ];

        $json_payload   = wp_json_encode($data, JSON_UNESCAPED_UNICODE);
        $config_payload = wp_json_encode($config, JSON_UNESCAPED_UNICODE);

        return '<div class="' . esc_attr($host_classes) . '" data-css-url="' . esc_url($css_url) . '" data-config="' . esc_attr($config_payload) . '" style="display:block;width:100%;max-width:100%;">'
            . '<script type="application/json" class="wporgchart-json">' . $json_payload . '</script>'
            . '</div>';
    }
}

function orgcharts_boot() {
    return Org_Charts::instance();
}
add_action('plugins_loaded', 'orgcharts_boot');
