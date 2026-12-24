import type { ExamCategory } from '@fluy/contracts/api';
import { Bug, Droplet, Eye, HeartPulse, Image, Microscope, PawPrint, Shapes, TestTube, Thermometer, type LucideIcon } from 'lucide-react';
import { plain } from './format.ts';

/** Na ordem em que aparecem nas telas. */
export const categories: readonly { id: ExamCategory; name: string; icon: LucideIcon }[] = [
  { id: 'imaging', name: 'Imagem', icon: Image },
  { id: 'heart', name: 'Coração', icon: HeartPulse },
  { id: 'blood', name: 'Sangue', icon: Droplet },
  { id: 'urine_stool', name: 'Urina e fezes', icon: TestTube },
  { id: 'infections', name: 'Infecções', icon: Bug },
  { id: 'hormones', name: 'Hormônios', icon: Thermometer },
  { id: 'tissue', name: 'Citologia e biópsia', icon: Microscope },
  { id: 'skin', name: 'Pele e ouvido', icon: PawPrint },
  { id: 'eyes', name: 'Olhos', icon: Eye },
  { id: 'other', name: 'Outros', icon: Shapes },
];

/** As categorias que têm algum item, cada uma com os seus. */
export const byCategory = <T extends { category: ExamCategory }>(items: readonly T[]) =>
  categories.map((category) => ({ ...category, items: items.filter((item) => item.category === category.id) })).filter((category) => category.items.length);

/** Busca pelo nome e pelos outros nomes do exame. Quem começa com o texto vem primeiro; no empate, o mais usado e depois o nome mais curto, que costuma ser o exame mais comum. */
export function searchTypes<T extends { name: string; also: string; uses: number }>(types: readonly T[], term: string): T[] {
  const wanted = plain(term.trim());
  if (!wanted) return [];
  const rank = ({ name, also }: T) => {
    if (plain(name).startsWith(wanted)) return 0;
    const others = plain(also).split(',').map((item) => item.trim());
    if (others.includes(wanted)) return 1;
    if (plain(name).includes(wanted)) return 2;
    // Com uma ou duas letras, o meio dos outros nomes só traria ruído.
    return others.some((item) => item.startsWith(wanted) || (wanted.length > 2 && item.includes(wanted))) ? 3 : 4;
  };
  return types.map((type) => ({ type, order: rank(type) })).filter((item) => item.order < 4).sort((a, b) => a.order - b.order || b.type.uses - a.type.uses || a.type.name.length - b.type.name.length).map((item) => item.type);
}
