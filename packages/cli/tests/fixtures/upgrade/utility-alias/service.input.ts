import { Utility } from "@meghjs/core";

@Utility()
export class Slugger {
  slug(text: string) {
    return text.toLowerCase().replace(/\s+/g, "-");
  }
}
