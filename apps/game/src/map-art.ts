import { assetUrl } from "./asset-url";

/** Existing maps reuse their shipped artwork; imported GLB maps use stable local gradients. */
export function mapArt(map: string): string {
  if (map === "dust2" || map === "mirage")
    return 'url("' + assetUrl("/ui/home/" + map + ".webp") + '")';
  switch (map) {
    case "assault":
      return "linear-gradient(135deg, #38434d 0%, #1b2831 48%, #7a674e 100%)";
    case "italy":
      return "linear-gradient(135deg, #7f6045 0%, #333d3a 48%, #a77b51 100%)";
    case "office":
      return "linear-gradient(135deg, #9aa6a9 0%, #3c4a50 48%, #24323c 100%)";
    default:
      throw new Error("No main-menu artwork is configured for map: " + map);
  }
}
