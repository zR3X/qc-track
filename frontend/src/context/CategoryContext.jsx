import { createContext, useContext } from "react";
import { CATEGORIES, getCategory } from "../lib/categories";

const CategoryContext = createContext(CATEGORIES.op);

export function CategoryProvider({ category = "op", children }) {
  return (
    <CategoryContext.Provider value={getCategory(category)}>
      {children}
    </CategoryContext.Provider>
  );
}

export function useCategory() {
  return useContext(CategoryContext);
}
