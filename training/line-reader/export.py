"""Turn trained weights into the two files the app loads.

python3 export.py reader.pt ../../public/models/uyghur-line-YYYYMM

writes .onnx (the network) and .json (its characters). Give a new model a new
name, also in src/ocr/neural/models.js: browsers keep models by name.
"""
import json
import os
import sys

import numpy as np
import onnx
import onnxruntime
import torch
from onnx import TensorProto, helper, numpy_helper

import network as net

# The published network knows 747 characters: the Arabic letters of many
# languages, accented Latin, Greek, all sorts of signs. Only these are kept.
KEEP = set('ئابپتجچخدرزژسشغفقكگڭلمنھوۇۆۈۋېىيەھ' '،؛؟«»' '0123456789'
           'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz' 'ëöüéËÖÜÉ' ' .,:;!?()[]"\'%+-=/&@#*_№•°$€¥'
           '—“”‹›<>×÷±≈≠≤≥√π~§¹²³©®·□' '①②③④⑤⑥⑦⑧⑨⑩'
           'آأإةءؤحذصضطظعهيىکی')


class Reader(torch.nn.Module):
    def __init__(self, network, kept):
        super().__init__()
        self.network = network
        self.register_buffer('kept', torch.tensor(kept))

    def forward(self, line):
        return net.scores(self.network, line).index_select(2, self.kept).softmax(2)


def halve(model):
    """Store the weights in 16 bits. They are widened again once, when the app loads them."""
    widen, stored = [], []
    for tensor in model.graph.initializer:
        values = numpy_helper.to_array(tensor)
        if values.dtype == np.float32 and values.size >= 256:
            stored.append(numpy_helper.from_array(values.astype('float16'), f'{tensor.name}_16'))
            widen.append(helper.make_node('Cast', [f'{tensor.name}_16'], [tensor.name], to=TensorProto.FLOAT))
        else:
            stored.append(tensor)
    nodes = widen + list(model.graph.node)
    del model.graph.initializer[:], model.graph.node[:]
    model.graph.initializer.extend(stored)
    model.graph.node.extend(nodes)
    return model


def main(weights, out):
    characters = net.characters()
    kept = [i for i, c in enumerate(characters) if i == 0 or c in KEEP]
    json.dump([characters[i] for i in kept], open(f'{out}.json', 'w', encoding='utf8'), ensure_ascii=False)

    network = net.load()
    network.load_state_dict(torch.load(weights, weights_only=True))
    reader = Reader(network, kept).eval()
    with torch.no_grad():
        torch.onnx.export(reader, (torch.zeros(1, 3, 48, 328),), f'{out}.tmp', input_names=['line'], output_names=['scores'],
                          dynamic_axes={'line': {0: 'n', 3: 'width'}, 'scores': {0: 'n', 1: 'steps'}}, opset_version=17, dynamo=False)
    onnx.save(halve(onnx.load(f'{out}.tmp')), f'{out}.onnx')
    os.remove(f'{out}.tmp')

    session = onnxruntime.InferenceSession(f'{out}.onnx', providers=['CPUExecutionProvider'])
    for width in (128, 328, 1200):
        line = torch.rand(1, 3, 48, width) * 2 - 1
        with torch.no_grad():
            difference = np.abs(session.run(None, {'line': line.numpy()})[0] - reader(line).numpy()).max()
        print(f'{width} pixels: answers differ by at most {difference:.4f}')
    print(len(kept), 'characters,', os.path.getsize(f'{out}.onnx') // 1024, 'KB')


if __name__ == '__main__':
    main(*sys.argv[1:3])
