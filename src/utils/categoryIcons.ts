import {
  Beef,
  ChefHat,
  Clock,
  Croissant,
  Flame,
  Soup,
  UtensilsCrossed,
} from 'lucide-react';
import { RecipeCategory } from '../types/recipe';

export function getCategoryIcon(category: RecipeCategory) {
  switch (category) {
    case 'Doordeweeks & Snel':
      return Clock;
    case 'Stoof, Oven & Comfort':
      return Flame;
    case 'Pasta, Rijst & Noedels':
      return UtensilsCrossed;
    case 'Vlees, Burgers & Streetfood':
      return Beef;
    case 'Soepen & Maaltijdsalades':
      return Soup;
    case 'Bijgerechten, Sauzen & Basis':
      return ChefHat;
    case 'Ontbijt, Lunch & Bakken':
      return Croissant;
  }
}
