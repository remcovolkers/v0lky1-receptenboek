import {
  Beef,
  Beer,
  CakeSlice,
  Carrot,
  ChefHat,
  CookingPot,
  Croissant,
  Droplets,
  Fish,
  Flame,
  Landmark,
  Leaf,
  LucideIcon,
  MoonStar,
  Pizza,
  Salad,
  Soup,
  Sparkles,
  Star,
  Sun,
  Utensils,
  UtensilsCrossed,
  Wheat,
  Wind,
} from 'lucide-react';
import { RecipeCategory, RecipeCuisine } from '../types/recipe';

const CATEGORY_ICON_MAP: Record<RecipeCategory, LucideIcon> = {
  'Vlees & Kip': Beef,
  'Vis & Zeevruchten': Fish,
  Vegetarisch: Leaf,
  Stoof: Flame,
  Ovenschotels: CookingPot,
  Stamppot: Utensils,
  Eenpansgerechten: ChefHat,
  'Pasta & Risotto': Wheat,
  'Rijst & Noedels': UtensilsCrossed,
  'Burgers, Pizza & Streetfood': Pizza,
  Soepen: Soup,
  'Salades & Bowls': Salad,
  'Ontbijt & Lunch': Croissant,
  'Taart, Gebak & Zoet': CakeSlice,
  'Bijgerechten & Borrel': Carrot,
  'Sauzen & Basis': Droplets,
};

const CUISINE_ICON_MAP: Record<RecipeCuisine, LucideIcon> = {
  Hollands: Wind,
  Italiaans: Pizza,
  Mexicaans: Flame,
  Aziatisch: Soup,
  Amerikaans: Star,
  'Brits & Pub': Beer,
  Frans: Croissant,
  Spaans: Sun,
  Grieks: Landmark,
  'Midden-Oosters': MoonStar,
  Indiaas: Sparkles,
};

export function getCategoryIcon(category: RecipeCategory): LucideIcon {
  return CATEGORY_ICON_MAP[category] ?? CookingPot;
}

export function getCuisineIcon(cuisine: RecipeCuisine): LucideIcon {
  return CUISINE_ICON_MAP[cuisine] ?? Wind;
}
