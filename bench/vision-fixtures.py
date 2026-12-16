"""Generate locally from scikit-image's example data (not bundled with local-ai)."""
import sys
from pathlib import Path
from skimage import data
from PIL import Image
folder = Path(sys.argv[1])
folder.mkdir(parents=True, exist_ok=True)
for name, load in [('astronaut', data.astronaut), ('coffee', data.coffee), ('cat', data.chelsea)]:
    Image.fromarray(load()).save(folder / (name + '.png'))
