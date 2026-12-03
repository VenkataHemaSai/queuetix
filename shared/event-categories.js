export const categories = {
  movies: "Movies",
  music: "Concerts and music",
  sports: "Sports",
  comedy: "Comedy",
  theatre: "Theatre",
  festivals: "Festivals",
  conferences: "Conferences",
  workshops: "Workshops",
  college: "College events",
  travel: "Travel",
  other: "Other",
};

export const layoutCategories = {
  cinema: "movies",
  concert: "music",
  bus: "travel",
};

export function eventCategory(event) {
  return event.category ?? layoutCategories[event.type] ?? "other";
}
