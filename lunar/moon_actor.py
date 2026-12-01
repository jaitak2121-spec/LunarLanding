"""Read-only inference for the published PPO actor's numeric weights."""
import numpy as np


def actor_policy(layers):
    arrays = tuple((np.asarray(layer["weight"], dtype=np.float32),
                    np.asarray(layer["bias"], dtype=np.float32)) for layer in layers)

    def predict(observation):
        for weight, bias in arrays[:-1]:
            observation = np.tanh(weight @ observation + bias)
        weight, bias = arrays[-1]
        return np.clip(weight @ observation + bias, -1, 1)

    return predict
