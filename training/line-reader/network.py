"""PaddleOCR's small reader for Arabic script, as a PyTorch model to train further.

arabic_PP-OCRv5_mobile_rec, by the PaddleOCR team, Apache-2.0: two million
weights, made to run on a phone. It takes a line 48 pixels high and gives one
answer for every 8 pixels of its width.
"""
import os

import torch
import torch.nn as nn
import torch.nn.functional as F
from huggingface_hub import hf_hub_download
from transformers import PPOCRV5MobileRecForTextRecognition as Network
from transformers.models.pp_lcnet_v3.modeling_pp_lcnet_v3 import PPLCNetV3LearnableRepLayer as Branched

BASE = os.environ.get('BASE', 'PaddlePaddle/arabic_PP-OCRv5_mobile_rec_safetensors')
BASE_ONNX = 'PaddlePaddle/arabic_PP-OCRv5_mobile_rec_onnx'


def load():
    """The network as published, its side branches folded away (see fold)."""
    return fold(Network.from_pretrained(BASE, dtype=torch.float32).eval())


def scores(network, pictures):
    """What the network answers, before the softmax."""
    seen = network.model(pictures).last_hidden_state
    return network.head.head(network.head.encoder(seen).last_hidden_state)


def characters():
    """What each answer stands for. 0 is "nothing new", the last one a space."""
    path = os.environ.get('CHARACTERS') or hf_hub_download(BASE_ONNX, 'inference.yml')
    found, inside = [], False
    for line in open(path, encoding='utf8').read().split('\n'):
        if 'character_dict:' in line:
            inside = True
        elif inside:
            entry = line.strip()
            if not entry.startswith('- '):
                break
            entry = entry[2:]
            if len(entry) > 2 and entry[0] == entry[-1] == "'":
                entry = entry[1:-1].replace("''", "'")
            elif len(entry) > 2 and entry[0] == entry[-1] == '"':
                entry = entry[1:-1].encode().decode('unicode_escape')
            found.append(entry)
    return ['', *found, ' ']


# --- One convolution in place of several side by side -------------------------
#
# The published network learns with up to six small convolutions next to each
# other whose answers are added up. One convolution with the sum of their
# weights gives the same answers in a fraction of the time, and learns too.

def fold(network):
    for name, module in list(network.named_modules()):
        if isinstance(module, Branched):
            parent, _, last = name.rpartition('.')
            setattr(network.get_submodule(parent), last, Folded(module))
    return network


class Folded(nn.Module):
    def __init__(self, branched):
        super().__init__()
        branches = [(b.convolution, b.normalization) for b in branched.conv_symmetric]
        if branched.conv_small_symmetric is not None:
            branches.append((branched.conv_small_symmetric.convolution, branched.conv_small_symmetric.normalization))
        if branched.identity is not None:
            branches.append((None, branched.identity))
        with torch.no_grad():
            weights, biases = zip(*[_as_one(conv, norm, branched) for conv, norm in branches])
            weight = sum(weights) * branched.lab.scale
            bias = sum(biases) * branched.lab.scale + branched.lab.bias
        self.conv = nn.Conv2d(branched.in_channels, branched.out_channels, branched.kernel_size, branched.stride,
                              branched.padding, groups=branched.groups, bias=True)
        self.conv.weight.data.copy_(weight)
        self.conv.bias.data.copy_(bias.reshape(-1))
        self.act = branched.act if branched.stride != 2 else nn.Identity()

    def forward(self, x):
        return self.act(self.conv(x))


def _as_one(conv, norm, branched):
    """Weight and bias of a convolution with the normalisation after it."""
    size, groups, channels = branched.kernel_size, branched.groups, branched.in_channels
    if conv is None:                                    # the branch that only passes its input on
        weight = torch.zeros(channels, channels // groups, size, size)
        i = torch.arange(channels)
        weight[i, i % (channels // groups), size // 2, size // 2] = 1
    else:
        weight = F.pad(conv.weight, [(size - conv.weight.shape[2]) // 2] * 4)
    spread = (norm.running_var + norm.eps).sqrt()
    return weight * (norm.weight / spread).view(-1, 1, 1, 1), norm.bias - norm.running_mean * norm.weight / spread
