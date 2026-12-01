"""Synthetic EIR generator (TV3). All output is labelled synthetic."""

from tools.synth_eir.dataset import write_dataset
from tools.synth_eir.generator import Sample, generate_batch, generate_sample

__all__ = ["Sample", "generate_batch", "generate_sample", "write_dataset"]
