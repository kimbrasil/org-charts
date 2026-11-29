<?php
if (!defined('ABSPATH')) {
    exit;
}
?>
<div class="wrap">
    <h1><?php esc_html_e('Organogramas v2.3 — Guia de Uso', 'org-charts'); ?></h1>
    <p><?php esc_html_e('Motor vetorial em tempo real (caixas DIV livres + conectores SVG dinâmicos + isolamento total Shadow DOM), com governança CSV/JSON, temas institucionais, busca, colapso, acessibilidade e exportação nativa sem dependências externas.', 'org-charts'); ?></p>

    <h2><?php esc_html_e('1. Como criar, importar e publicar', 'org-charts'); ?></h2>
    <ol>
        <li><?php esc_html_e('Acesse Organogramas → Adicionar Novo e monte a hierarquia na árvore — ou use "Importar CSV" (com validação prévia de IDs duplicados, ciclos e órfãos) / "Backup JSON".', 'org-charts'); ?></li>
        <li><?php esc_html_e('No Preview Interativo logo acima da árvore, clique e arraste qualquer caixa livremente para ajustar a posição — os traços SVG são redesenhados automaticamente em tempo real.', 'org-charts'); ?></li>
        <li><?php esc_html_e('Use Desfazer/Refazer (Ctrl+Z / Ctrl+Y), clonar ramo, reordenar nós ou aplicar um Tema Institucional na lateral direita.', 'org-charts'); ?></li>
        <li><?php esc_html_e('Copie o shortcode [custom_org_chart id="123"] e cole em qualquer página ou post no Editor Clássico.', 'org-charts'); ?></li>
    </ol>

    <h2><?php esc_html_e('2. Parâmetros opcionais do Shortcode', 'org-charts'); ?></h2>
    <p><code>[custom_org_chart id="123" theme="academic" search="true" collapse="true" depth="2" export="true"]</code></p>
    <table class="widefat striped" style="max-width: 820px; margin-bottom: 18px;">
        <thead>
            <tr>
                <th><?php esc_html_e('Atributo', 'org-charts'); ?></th>
                <th><?php esc_html_e('Valores / Descrição', 'org-charts'); ?></th>
            </tr>
        </thead>
        <tbody>
            <tr>
                <td><code>theme</code></td>
                <td><code>custom</code>, <code>academic</code>, <code>government</code>, <code>neutral</code>, <code>contrast</code></td>
            </tr>
            <tr>
                <td><code>search</code></td>
                <td><code>true</code> / <code>false</code> — <?php esc_html_e('Exibe barra de busca instantânea (insensível a acentos) com destaque e navegação.', 'org-charts'); ?></td>
            </tr>
            <tr>
                <td><code>collapse</code></td>
                <td><code>true</code> / <code>false</code> — <?php esc_html_e('Permite recolher e expandir ramos com recálculo automático do layout.', 'org-charts'); ?></td>
            </tr>
            <tr>
                <td><code>depth</code></td>
                <td><code>0</code> <?php esc_html_e('(todos abertos) ou número de níveis visíveis inicialmente (ex.: 2).', 'org-charts'); ?></td>
            </tr>
            <tr>
                <td><code>export</code></td>
                <td><code>true</code> / <code>false</code> — <?php esc_html_e('Exibe botões nativos para baixar PNG (2x), SVG vetorial puro e Imprimir / salvar em PDF.', 'org-charts'); ?></td>
            </tr>
            <tr>
                <td><code>fullscreen</code></td>
                <td><code>true</code> / <code>false</code> — <?php esc_html_e('Exibe o botão de alternar para visualização em Tela Cheia no topo do organograma.', 'org-charts'); ?></td>
            </tr>
        </tbody>
    </table>

    <h2><?php esc_html_e('3. Modos de Exibição e Posicionamento Automático', 'org-charts'); ?></h2>
    <table class="widefat striped" style="max-width: 820px;">
        <thead>
            <tr>
                <th><?php esc_html_e('Modo', 'org-charts'); ?></th>
                <th><?php esc_html_e('Comportamento Visual', 'org-charts'); ?></th>
            </tr>
        </thead>
        <tbody>
            <tr>
                <td><strong><?php esc_html_e('1. Padrão (Filhos Horizontais)', 'org-charts'); ?></strong></td>
                <td><?php esc_html_e('Abre os filhos lado a lado em colunas fluidas conectadas ao barramento horizontal.', 'org-charts'); ?></td>
            </tr>
            <tr>
                <td><strong><?php esc_html_e('2. Pilha Vertical (Lista Lateral)', 'org-charts'); ?></strong></td>
                <td><?php esc_html_e('Empilha os filhos verticalmente com linha-guia à esquerda, evitando que o organograma fique largo demais.', 'org-charts'); ?></td>
            </tr>
            <tr>
                <td><strong><?php esc_html_e('3. Staff Esquerdo', 'org-charts'); ?></strong></td>
                <td><?php esc_html_e('Posiciona o nó na lateral esquerda da linha vertical que desce da caixa pai (ex.: Secretarias / Gabinetes).', 'org-charts'); ?></td>
            </tr>
            <tr>
                <td><strong><?php esc_html_e('4. Staff Direito', 'org-charts'); ?></strong></td>
                <td><?php esc_html_e('Posiciona o nó na lateral direita da caixa pai sem sobrepor colunas vizinhas (ex.: Assessorias).', 'org-charts'); ?></td>
            </tr>
            <tr>
                <td><strong><?php esc_html_e('5. Topo Empilhado', 'org-charts'); ?></strong></td>
                <td><?php esc_html_e('Adiciona um Bloco Superior Colado com cor e título próprios logo acima do nó principal (ex.: Congregação acima da Diretoria).', 'org-charts'); ?></td>
            </tr>
        </tbody>
    </table>
</div>
