import { finalizeCapture } from "../../shared/finalize";

const params = new URLSearchParams(location.search);
const id = params.get("id");

if (id) {
  finalizeCapture(id).catch((error) => {
    console.error(error);
  });
}
