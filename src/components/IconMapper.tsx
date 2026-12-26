import * as Icons from 'lucide-react';
import type { LucideProps } from 'lucide-react';

interface IconMapperProps extends LucideProps {
  name: string;
}

const FALLBACK_ICON = Icons.Grid2X2;

export function IconMapper({ name, ...props }: IconMapperProps) {
  const IconComp =
    (Icons as unknown as Record<string, React.ComponentType<LucideProps>>)[name] || FALLBACK_ICON;
  return <IconComp {...props} />;
}
