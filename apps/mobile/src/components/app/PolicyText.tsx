import { Col, Text } from '@/components/ui';

/**
 * Policy documents are short Markdown: `#`/`##` headings and paragraphs
 * (numbered lines stay as written). Enough for c-legal without a renderer.
 */
export function PolicyText({ source }: { source: string }) {
  const blocks = source
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean);
  return (
    <Col gap={12} testID="policy-text">
      {blocks.map((block, i) => {
        if (block.startsWith('## '))
          return (
            <Text key={i} variant="h3" accessibilityRole="header">
              {block.slice(3)}
            </Text>
          );
        if (block.startsWith('# '))
          return (
            <Text key={i} variant="h2" accessibilityRole="header">
              {block.slice(2)}
            </Text>
          );
        return (
          <Col key={i} gap={6}>
            {block.split('\n').map((line, j) => (
              <Text key={j} variant="body" color="ink">
                {line}
              </Text>
            ))}
          </Col>
        );
      })}
    </Col>
  );
}
