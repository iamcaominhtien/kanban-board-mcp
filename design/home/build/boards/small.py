import sys
from PIL import Image
for a in sys.argv[2:]:
    i=Image.open(f'out/{a}.png').convert('RGB');z=int(sys.argv[1]);i=i.resize((z,i.height*z//i.width),1);i.save(f'../t8_{a}.jpg',quality=82)
