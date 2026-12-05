import { Injectable } from "@meghjs/core";

@Injectable()
export class Slugger {
  slug(text: string) {
    return text.toLowerCase().replace(/\s+/g, "-");
  }
}
